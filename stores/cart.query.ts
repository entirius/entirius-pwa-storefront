// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { API_CART_ROUTE, API_CART_ITEMS_ROUTE } from "@/API/api.routes";
import { NORM_CART, type RawCart } from "@/utils/NORMALIZERS/cart.normalizer";
import type { CartItem } from "@/stores/cart.store";
import type { COOKIE_ACCESS } from "@/API/api";
import type { create_api } from "@/API/api.context";

type Api = ReturnType<typeof create_api>;

const to_items = (items: Record<string, CartItem>) =>
  Object.values(items).map((i) => ({ sku: i.sku, quantity: i.quantity }));

// One try per cart and language: an answer that keeps the old language or an error is left alone, not looped on.
const language_tried = new Set<string>();

// The cart answered in another language than the page's: say the page's, alone. The body has no items (a PATCH with
// items replaces the lines: from a stale tab it would revert them). Awaited here, so it is the only write of the cart
// at that moment. A failed PATCH leaves the cart as it was.
async function follow_language(
  api: Api,
  cart: RawCart | undefined,
  language: string | undefined,
): Promise<RawCart | undefined> {
  if (!language || !cart?.cart_id || !cart.language_code || cart.language_code === language) return cart;
  const tried = `${cart.cart_id}:${language}`;
  if (language_tried.has(tried)) return cart;
  language_tried.add(tried);
  const [error, response] = await api.FETCH_METHOD<RawCart>(API_CART_ITEMS_ROUTE, {
    method: "PATCH",
    body: JSON.stringify({ language_code: language }),
  });
  return error ? cart : response;
}

// Client-driven sync: the backend cart is a projection of the local cart.
// - no cid            -> POST /carts/            (create), store cart_id in cid
// - cid + items       -> PATCH /carts/{cid}/items/ (full-replace); on a 404 (e.g. the
//                        cart was ordered) drop cid and create a new one
// - cid + empty local -> DELETE /carts/{cid}/    (clear cid)
// v2 carts are otherwise immutable; /items/ is the only update path.
// The cart keeps a language (names of its shipping and payment methods, messages, order data). The POST carries the
// page's; a cart that answers in another one (the visitor switched language) gets one more PATCH with only
// `language_code`, which keeps its lines. A backend that sends no `language_code` is left alone.
export const cart_query = (
  api: Api,
  access: COOKIE_ACCESS,
  items: Record<string, CartItem>,
  currency: string,
  // Auth identity (uid, or null when guest). Included in the key so a login /
  // logout re-syncs the cart with the bearer token. Only a cart created (POST)
  // with the token belongs to the customer; a PATCH does not bind a guest cart.
  authId: string | null,
) => ({
  queryKey: ["cart", to_items(items), currency, authId] as const,
  staleTime: 0,
  queryFn: async () => {
    const cid = access.get("cid");
    const language = access.get("lg") ?? undefined;
    const list = to_items(items);
    const body = JSON.stringify({ items: list, currency_code: currency });

    if (list.length === 0) {
      if (cid) {
        await api.FETCH_METHOD(API_CART_ROUTE, { method: "DELETE" });
        access.delete?.("cid");
      }
      return null;
    }

    if (cid) {
      const [error, response] = await api.FETCH_METHOD<RawCart>(API_CART_ITEMS_ROUTE, {
        method: "PATCH",
        body,
      });
      if (!error) return NORM_CART(await follow_language(api, response, language));
      if (error.status !== 404) throw new Error(error.message);
      access.delete?.("cid");
    }

    const [error, response] = await api.FETCH_METHOD<RawCart>(API_CART_ROUTE, {
      method: "POST",
      body: JSON.stringify({ items: list, currency_code: currency, language_code: language }),
    });
    if (error) throw new Error(error.message);
    const id = response?.cart_id;
    if (id) access.set?.("cid", String(id));
    return NORM_CART(response);
  },
});
