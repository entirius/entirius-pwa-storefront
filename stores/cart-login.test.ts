// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_CART_ITEMS_ROUTE, API_CART_LATEST_ROUTE, API_CART_ROUTE, API_PRODUCTS_ROUTE } from "@/API/api.routes";
import { clear_cart_on_logout, merge_cart_items, merge_cart_on_login } from "./cart-login";
import { cart_query } from "./cart.query";
import { useCartStore, type CartItem } from "./cart.store";

// The backend and the cookies are fakes; the order of their calls is what the tests read.
const fake = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  fetch_method: vi.fn(),
}));
vi.mock("@/API/access/api.client-access", () => ({
  make_client_access: () => ({
    get: (key: string) => fake.cookies.get(key) ?? null,
    set: (key: string, value: string) => void fake.cookies.set(key, value),
    delete: (key: string) => void fake.cookies.delete(key),
  }),
}));
vi.mock("@/API/api.context", () => ({ create_api: () => ({ FETCH_METHOD: fake.fetch_method }) }));

const item = (sku: string, quantity: number): CartItem => ({
  sku,
  name: `Product ${sku}`,
  url_key: sku.toLowerCase(),
  parent: null,
  product_type: "SIMPLE",
  description: "",
  price: { gross: "10.00", currency: "EUR" },
  media: [],
  quantity,
});
const product = (sku: string): Omit<CartItem, "quantity"> => ({
  sku,
  name: `Product ${sku}`,
  url_key: sku.toLowerCase(),
  parent: null,
  product_type: "SIMPLE",
  description: "",
  price: { gross: "10.00", currency: "EUR" },
  media: [],
});

describe("merge_cart_items", () => {
  it("adds the saved cart's lines to the local cart and sums a shared SKU", () => {
    const merged = merge_cart_items({ A: item("A", 1), B: item("B", 2) }, [
      { sku: "B", quantity: 3 },
      { sku: "C", quantity: 1 },
    ], { C: product("C") });
    expect(Object.fromEntries(Object.entries(merged).map(([sku, i]) => [sku, i.quantity]))).toEqual({
      A: 1,
      B: 5,
      C: 1,
    });
    expect(merged.C.name).toBe("Product C");
  });

  it("leaves out a saved line whose product is unknown or empty", () => {
    const merged = merge_cart_items({}, [
      { sku: "GONE", quantity: 1 },
      { sku: "C", quantity: 0 },
    ], { C: product("C") });
    expect(merged).toEqual({});
  });

  it("leaves out the saved cart's gift: it stays on the backend cart through its code", () => {
    const merged = merge_cart_items({ A: item("A", 1) }, [
      { sku: "A", quantity: 1, is_gratis: true },
      { sku: "G", quantity: 2, is_gratis: true },
    ], { G: product("G") });
    expect(Object.fromEntries(Object.entries(merged).map(([sku, i]) => [sku, i.quantity]))).toEqual({ A: 1 });
  });

  it("keeps the local quantity of a SKU when both are the same cart", () => {
    const merged = merge_cart_items({ A: item("A", 1), B: item("B", 3) }, [
      { sku: "B", quantity: 3 },
      { sku: "C", quantity: 1 },
    ], { C: product("C") }, true);
    expect(Object.fromEntries(Object.entries(merged).map(([sku, i]) => [sku, i.quantity]))).toEqual({ A: 1, B: 3, C: 1 });
  });

  it("does not change the local cart object", () => {
    const local = { A: item("A", 1) };
    merge_cart_items(local, [{ sku: "A", quantity: 1 }], {});
    expect(local.A.quantity).toBe(1);
  });
});

describe("the cart at login", () => {
  type Call = { route: string; method: string; cid: string | null; body?: { items: { sku: string; quantity: number }[] } };
  let calls: Call[];
  let release_latest: (answer: unknown) => void;

  const raw_product = (sku: string) => ({
    sku,
    name: `Product ${sku}`,
    url_key: sku.toLowerCase(),
    product_type: "SIMPLE",
    prices: [],
    media: [],
  });
  const label = (route: string) => (route === API_CART_ITEMS_ROUTE ? "items" : "cart");
  const writes = () => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${label(c.route)} ${c.cid}`);
  const sync = () => cart_query(api, access, useCartStore.getState().items, "PLN", "en", "u1").queryFn();
  const access = { get: (k: string) => fake.cookies.get(k) ?? null, set: (k: string, v: string) => void fake.cookies.set(k, v), delete: (k: string) => void fake.cookies.delete(k) };
  const api = { FETCH_METHOD: (...args: unknown[]) => fake.fetch_method(...args) } as never;
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const quantities = () => Object.fromEntries(Object.values(useCartStore.getState().items).map((i) => [i.sku, i.quantity]));

  // latest answers when the test says so; the rest answers at once.
  function backend(latest: "held" | "fail" | "none") {
    fake.fetch_method.mockImplementation(async (route: string, init?: { method?: string; body?: string; querys?: { sku: string[] } }) => {
      calls.push({ route, method: init?.method ?? "GET", cid: fake.cookies.get("cid") ?? null, body: init?.body && JSON.parse(init.body) });
      if (route === API_CART_LATEST_ROUTE) {
        if (latest === "fail") return [{ status: 500, message: "boom" }, undefined];
        if (latest === "none") return [{ status: 404, message: "none" }, undefined];
        return [undefined, await new Promise((resolve) => (release_latest = resolve))];
      }
      if (route === API_PRODUCTS_ROUTE) return [undefined, { results: init?.querys?.sku.map(raw_product) }];
      if (route === API_CART_ITEMS_ROUTE || (route === API_CART_ROUTE && init?.method === "POST")) {
        return [undefined, { cart_id: fake.cookies.get("cid") ?? "created" }];
      }
      return [undefined, undefined];
    });
  }

  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    calls = [];
    fake.cookies.clear();
    fake.fetch_method.mockReset();
    useCartStore.setState({ items: {} });
  });

  it("the sync writes nothing between the merge request and the adoption of its answer", async () => {
    backend("held");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const merging = merge_cart_on_login();
    const syncing = sync();
    await flush();
    expect(writes()).toEqual([]);

    release_latest({ cart_id: "saved", items: [{ sku: "B", quantity: 2 }] });
    await Promise.all([merging, syncing]);

    expect(writes()).toEqual(["DELETE cart guest", "PATCH items saved"]);
    expect(quantities()).toEqual({ A: 1, B: 2 });
    expect(calls.at(-1)?.body?.items).toEqual([{ sku: "A", quantity: 1 }, { sku: "B", quantity: 2 }]);
    expect(fake.cookies.get("cid")).toBe("saved");
  });

  it("a sync already running finishes before the merge starts", async () => {
    backend("held");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const syncing = sync();
    const merging = merge_cart_on_login();
    await flush();
    expect(calls.map((c) => `${c.method} ${c.cid}`)).toEqual(["PATCH guest", "GET guest"]);

    release_latest({ cart_id: "saved", items: [] });
    await Promise.all([syncing, merging]);
    expect(fake.cookies.get("cid")).toBe("saved");
  });

  it("a failed merge reports it (false) and leaves both carts and the local lines as they were", async () => {
    backend("fail");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    expect(await merge_cart_on_login()).toBe(false);

    expect(writes()).toEqual([]);
    expect(fake.cookies.get("cid")).toBe("guest");
    expect(quantities()).toEqual({ A: 1 });
    // The queue is not stuck: the sync goes on with the guest cart.
    await sync();
    expect(writes()).toEqual(["PATCH items guest"]);
  });

  it("a failed products request is a failed merge too: reported, nothing deleted, nothing adopted", async () => {
    backend("held");
    const answer = fake.fetch_method.getMockImplementation()!;
    fake.fetch_method.mockImplementation(async (route: string, init?: object) =>
      route === API_PRODUCTS_ROUTE ? [{ status: 500, message: "boom" }, undefined] : answer(route, init));
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const merging = merge_cart_on_login();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "B", quantity: 2 }] });

    expect(await merging).toBe(false);
    expect(writes()).toEqual([]);
    expect(fake.cookies.get("cid")).toBe("guest");
    expect(quantities()).toEqual({ A: 1 });
  });

  it("a second login brings the saved cart back after the logout took it off the device", async () => {
    backend("held");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });
    let merging = merge_cart_on_login();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "B", quantity: 2 }] });
    await merging;
    await sync();
    expect(quantities()).toEqual({ A: 1, B: 2 });

    clear_cart_on_logout();
    expect(quantities()).toEqual({});
    expect(fake.cookies.has("cid")).toBe(false);

    calls.length = 0;
    merging = merge_cart_on_login();
    const syncing = sync();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "A", quantity: 1 }, { sku: "B", quantity: 2 }] });
    await Promise.all([merging, syncing]);

    expect(quantities()).toEqual({ A: 1, B: 2 });
    expect(fake.cookies.get("cid")).toBe("saved");
    expect(writes()).toEqual(["PATCH items saved"]);
  });

  it("without a saved cart the guest cart is closed and the sync creates the customer's", async () => {
    backend("none");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const merging = merge_cart_on_login();
    const syncing = sync();
    await Promise.all([merging, syncing]);

    expect(writes()).toEqual(["DELETE cart guest", "POST cart null"]);
    expect(fake.cookies.get("cid")).toBe("created");
  });

  it("a cart id the device still holds from the last session is not closed, and its lines come back", async () => {
    // What a stale cid cookie leaves: the saved cart's id on the device, an empty local cart.
    backend("held");
    fake.cookies.set("cid", "saved");

    const merging = merge_cart_on_login();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "A", quantity: 1 }, { sku: "B", quantity: 3 }] });

    expect(await merging).toBe(true);
    expect(writes()).toEqual([]);
    expect(fake.cookies.get("cid")).toBe("saved");
    expect(quantities()).toEqual({ A: 1, B: 3 });
  });

  it("a guest cart that cannot be closed fails the merge: nothing adopted, the saved cart untouched", async () => {
    backend("held");
    const answer = fake.fetch_method.getMockImplementation()!;
    fake.fetch_method.mockImplementation(async (route: string, init?: { method?: string }) =>
      route === API_CART_ROUTE && init?.method === "DELETE" ? [{ message: "timeout" }, undefined] : answer(route, init));
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const merging = merge_cart_on_login();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "B", quantity: 2 }] });

    expect(await merging).toBe(false);
    expect(fake.cookies.get("cid")).toBe("guest");
    expect(quantities()).toEqual({ A: 1 });
  });

  it("every request of the merge carries a timeout signal", async () => {
    backend("held");
    fake.cookies.set("cid", "guest");
    useCartStore.setState({ items: { A: item("A", 1) } });

    const merging = merge_cart_on_login();
    await flush();
    release_latest({ cart_id: "saved", items: [{ sku: "B", quantity: 2 }] });
    await merging;

    const signals = fake.fetch_method.mock.calls.map(([, init]) => init?.signal);
    expect(signals).toHaveLength(3);
    expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true);
  });
});
