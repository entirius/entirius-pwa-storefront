// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { make_client_access } from "@/API/access/api.client-access";
import { create_api } from "@/API/api.context";
import { API_CART_LATEST_ROUTE, API_CART_ROUTE, API_PRODUCTS_ROUTE } from "@/API/api.routes";
import { NORM_PRODUCTS_DATA, type RawProduct } from "@/utils/NORMALIZERS/product.normalizer";
import { useCartStore, type CartItem } from "@/stores/cart.store";
import { cart_write_signal, in_cart_write_order } from "@/stores/cart-write-queue";
import { _LOGGER } from "@/lib/logger";

type ServerLine = { sku: string; quantity: number; is_gratis?: boolean };

// The local cart plus the lines of the customer's saved cart; a SKU in both gets the sum of the
// quantities (the backend merge's "add"), unless both are the same cart (`same_cart`: the device still holds the
// saved cart's id), whose lines the local ones already count: the local quantity stays. Lines whose product is
// unknown (no longer sold) are left out, and so are gifts: the saved cart keeps its gift through the gift's code,
// the local cart holds bought products.
export function merge_cart_items(
  local: Record<string, CartItem>,
  server: ServerLine[],
  products: Record<string, Omit<CartItem, "quantity">>,
  same_cart = false,
): Record<string, CartItem> {
  const merged = { ...local };
  for (const line of server) {
    if (line.quantity <= 0 || line.is_gratis) continue;
    const existing = merged[line.sku];
    if (existing && same_cart) continue;
    if (existing) {
      merged[line.sku] = { ...existing, quantity: existing.quantity + line.quantity };
    } else if (products[line.sku]) {
      merged[line.sku] = { ...products[line.sku], quantity: line.quantity };
    }
  }
  return merged;
}

// Right after login, before the app flips to logged in. The local cart is the source of truth and
// the backend cart its projection, so the merge happens here, not in carts/{id}/merge/ (that one
// only takes an unbound guest cart, and the guest projection may be older than the local cart):
// - the customer has a saved cart → its lines join the local cart, `cid` becomes that cart and the
//   guest cart is closed; the next sync PATCHes the merged list into the customer's cart;
// - no saved cart → the guest cart is closed and `cid` cleared, so the next sync POSTs a new cart
//   with the token, which makes it the customer's (a PATCH with a token does not bind a guest cart).
// The merge is one step of the cart write queue (stores/cart-write-queue.ts): a sync already running finishes
// first, and a sync asked for meanwhile waits until the merge has adopted its answer (the local lines and `cid`
// change together, in one tick), then writes the merged lines to the merged cart.
// Same cart id on the device (logged in again): the local lines win, the saved cart only adds the lines the device
// lacks. A line removed here whose removal never reached the backend (its PATCH failed) comes back from the saved
// cart: nothing says the removal was meant, and a line too many is the safer mistake.
// Every request carries a timeout (stores/cart-write-queue.ts) so a stuck one cannot hold the login.
// Failures are logged and leave both carts and the local lines as they were (the answer is adopted only after
// everything it needs has arrived): login must not fail because of the cart. Returns whether the cart was merged.
export function merge_cart_on_login(): Promise<boolean> {
  return in_cart_write_order(merge_carts);
}

async function merge_carts(): Promise<boolean> {
  const access = make_client_access();
  const api = create_api(access);
  const guest_cid = access.get("cid");

  try {
    const [error, latest] = await api.FETCH_METHOD<{ cart_id?: string; items?: ServerLine[] }>(
      API_CART_LATEST_ROUTE,
      { signal: cart_write_signal() },
    );
    if (error && error.status !== 404) throw new Error(error.message);
    const customer_cid = error ? null : (latest?.cart_id ?? null);

    // The device already holds the saved cart's id (logged in again): that cart is not a guest cart to close, and
    // the local lines are not to be added to it a second time.
    const same_cart = customer_cid !== null && customer_cid === guest_cid;
    const saved = customer_cid ? await saved_lines(api, latest?.items ?? []) : null;

    if (guest_cid && !same_cart) {
      const [closed] = await api.FETCH_METHOD(API_CART_ROUTE, { method: "DELETE", signal: cart_write_signal() });
      if (closed && closed.status !== 404) throw new Error(closed.message);
    }
    // Adopt the answer: cid and lines change in one tick, so nothing reads one without the other.
    if (customer_cid) access.set?.("cid", customer_cid);
    else access.delete?.("cid");
    if (saved) {
      const items = merge_cart_items(useCartStore.getState().items, saved.lines, saved.products, same_cart);
      useCartStore.setState({ items });
    }
    return true;
  } catch (e) {
    _LOGGER({ type: "warning", message: "[cart] merge on login failed", print: e });
    return false;
  }
}

// The saved cart's lines, with the products of those the device does not know yet.
async function saved_lines(api: ReturnType<typeof create_api>, saved: ServerLine[]) {
  const lines = saved.map(({ sku, quantity, is_gratis }) => ({ sku, quantity, is_gratis }));
  const local = useCartStore.getState().items;
  const missing = lines.filter((l) => !l.is_gratis).map((l) => l.sku).filter((sku) => !local[sku]);
  const products: Record<string, Omit<CartItem, "quantity">> = {};
  if (missing.length) {
    const [error, response] = await api.FETCH_METHOD<{ results?: RawProduct[] }>(API_PRODUCTS_ROUTE, {
      querys: { sku: missing, page_size: missing.length },
      signal: cart_write_signal(),
    });
    if (error) throw new Error(error.message);
    for (const p of NORM_PRODUCTS_DATA(response?.results ?? [])) {
      products[p.sku] = { sku: p.sku, name: p.name, url_key: p.url_key, price: p.price, media: p.media };
    }
  }
  return { lines, products };
}

// On logout the cart stays with the account on the backend (restored by the next login) and leaves
// this browser, so the next visitor on the device starts with an empty cart.
export function clear_cart_on_logout(): void {
  make_client_access().delete?.("cid");
  useCartStore.getState().clear();
}
