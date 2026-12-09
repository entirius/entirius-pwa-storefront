// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { API_CART_ROUTE, API_CART_ITEMS_ROUTE } from "@/API/api.routes";
import { NORM_CART, type RawCart } from "@/utils/NORMALIZERS/cart.normalizer";
import { useCartStore, type CartItem } from "@/stores/cart.store";
import { cart_write_signal, in_cart_write_order } from "@/stores/cart-write-queue";
import type { COOKIE_ACCESS } from "@/API/api";
import type { create_api } from "@/API/api.context";

type Api = ReturnType<typeof create_api>;

const to_items = (items: Record<string, CartItem>) =>
  Object.values(items).map((i) => ({ sku: i.sku, quantity: i.quantity }));

// Client-driven sync: the backend cart is a projection of the local cart.
// - no cid            -> POST /carts/            (create), store cart_id in cid
// - cid + items       -> PATCH /carts/{cid}/items/ (full-replace); on a 404 (e.g. the
//                        cart was ordered) drop cid and create a new one
// - cid + empty local -> DELETE /carts/{cid}/    (clear cid)
// v2 carts are otherwise immutable; /items/ is the only update path.
// A sync runs in the cart write queue (stores/cart-write-queue.ts) and sends the local cart as it is when its turn
// comes, not as it was when the sync was asked for: a sync queued behind the merge at login, or behind an earlier
// sync, never writes lines that a later change has replaced. The key still follows the lines, so a change starts
// a sync of its own.
// The cart keeps a language (names of its shipping and payment methods, messages, order data). The page's goes in
// the body of every create and items PATCH: the backend changes the stored language in the same write, so a visitor
// who switches language, any number of times, keeps the cart and its lines. A backend that predates the field
// ignores it (its request schemas set no `extra` policy).
export const cart_query = (
  api: Api,
  access: COOKIE_ACCESS,
  items: Record<string, CartItem>,
  currency: string,
  // The page's language. Only in the key, like `authId`: a new language starts a sync, which sends the `lg` cookie
  // as it is when its turn comes. Without it the cart followed a language switch only because the switch drops
  // every cached query.
  language: string,
  // Auth identity (uid, or null when guest). Included in the key so a login /
  // logout re-syncs the cart with the bearer token. Only a cart created (POST)
  // with the token belongs to the customer; a PATCH does not bind a guest cart.
  authId: string | null,
) => ({
  queryKey: ["cart", to_items(items), currency, language, authId] as const,
  staleTime: 0,
  queryFn: () => in_cart_write_order(() => sync_cart(api, access, currency)),
});

async function sync_cart(api: Api, access: COOKIE_ACCESS, currency: string) {
  const cid = access.get("cid");
  const language = access.get("lg") ?? undefined;
  const list = to_items(useCartStore.getState().items);
  const body = JSON.stringify({ items: list, currency_code: currency, language_code: language });

  if (list.length === 0) {
    if (cid) {
      const [error] = await api.FETCH_METHOD(API_CART_ROUTE, { method: "DELETE", signal: cart_write_signal() });
      // A request that did not get through (timeout, 5xx) leaves the cart id: the cart is still there to close.
      if (error && error.status !== 404) throw new Error(error.message);
      access.delete?.("cid");
    }
    return null;
  }

  if (cid) {
    const [error, response] = await api.FETCH_METHOD<RawCart>(API_CART_ITEMS_ROUTE, {
      method: "PATCH",
      body,
      signal: cart_write_signal(),
    });
    if (!error) {
      // The id lives 30 days from its last write: an active cart renews it (unless the browser dropped or replaced it
      // while the write was on its way).
      if (access.get("cid") === cid) access.set?.("cid", cid);
      return NORM_CART(response);
    }
    if (error.status !== 404) throw new Error(error.message);
    access.delete?.("cid");
  }

  const [error, response] = await api.FETCH_METHOD<RawCart>(API_CART_ROUTE, {
    method: "POST",
    body,
    signal: cart_write_signal(),
  });
  if (error) throw new Error(error.message);
  const id = response?.cart_id;
  if (id) access.set?.("cid", String(id));
  return NORM_CART(response);
}
