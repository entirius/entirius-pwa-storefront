// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { cart_query } from "./cart.query";
import { useCartStore, type CartItem } from "./cart.store";
import type { COOKIE_ACCESS } from "@/API/api";
import type { create_api } from "@/API/api.context";

const items: Record<string, CartItem> = {
  A: {
    sku: "A",
    name: "Product A",
    url_key: "a",
    parent: null,
    product_type: "SIMPLE",
    description: "",
    price: { gross: "10.00", currency: "EUR" },
    media: [],
    quantity: 2,
  },
};

const fetch_method = vi.fn();
const api = { FETCH_METHOD: fetch_method } as unknown as ReturnType<typeof create_api>;

const make_access = (cid: string | undefined, others: Record<string, string> = {}) => {
  const cookies = new Map<string, string>([...(cid ? [["cid", cid] as [string, string]] : []), ...Object.entries(others)]);
  return {
    cookies,
    access: {
      get: (key: string) => cookies.get(key),
      set: (key: string, value: string) => void cookies.set(key, value),
      delete: (key: string) => void cookies.delete(key),
    } as unknown as COOKIE_ACCESS,
  };
};

// The sync sends the local cart as it is when its turn comes, so the lines go into the store.
const run = (access: COOKIE_ACCESS) => {
  useCartStore.setState({ items });
  const query = cart_query(api, access, items, "EUR", "en", null);
  return query.queryFn();
};

describe("cart_query", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    fetch_method.mockReset();
  });

  it("keys the cart on the page's language, so a new language starts a sync of its own", () => {
    const { access } = make_access("c1");
    const key = (language: string) => cart_query(api, access, items, "EUR", language, null).queryKey;
    expect(key("pl")).not.toEqual(key("en"));
    expect(key("en")).toEqual(key("en"));
  });

  it("drops a stale cid on a 404 and creates a new cart", async () => {
    fetch_method
      .mockResolvedValueOnce([{ status: 404, message: "Not found" }, null])
      .mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
    const { access, cookies } = make_access("old-cart");

    const cart = await run(access);

    expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["PATCH", "POST"]);
    expect(cookies.get("cid")).toBe("new-cart");
    expect(cart?.cart_id).toBe("new-cart");
  });

  it("keeps the cid and throws on any other error", async () => {
    fetch_method.mockResolvedValueOnce([{ status: 500, message: "Server error" }, null]);
    const { access, cookies } = make_access("old-cart");

    await expect(run(access)).rejects.toThrow("Server error");

    expect(fetch_method).toHaveBeenCalledTimes(1);
    expect(cookies.get("cid")).toBe("old-cart");
  });

  it("throws when the new cart cannot be created after a 404", async () => {
    fetch_method
      .mockResolvedValueOnce([{ status: 404, message: "Not found" }, null])
      .mockResolvedValueOnce([{ status: 500, message: "Server error" }, null]);
    const { access, cookies } = make_access("old-cart");

    await expect(run(access)).rejects.toThrow("Server error");

    expect(cookies.has("cid")).toBe(false);
  });

  it("keeps the cid when the PATCH succeeds", async () => {
    fetch_method.mockResolvedValueOnce([null, { cart_id: "old-cart" }]);
    const { access, cookies } = make_access("old-cart");

    await run(access);

    expect(fetch_method).toHaveBeenCalledTimes(1);
    expect(cookies.get("cid")).toBe("old-cart");
  });

  describe("cart language", () => {
    const body_of = (call: number) => JSON.parse(fetch_method.mock.calls[call][1].body);
    const methods = () => fetch_method.mock.calls.map(([, init]) => init.method);

    it("creates the cart in the page's language", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
      const { access, cookies } = make_access(undefined, { lg: "en" });

      await run(access);

      expect(body_of(0)).toEqual({ items: [{ sku: "A", quantity: 2 }], currency_code: "EUR", language_code: "en" });
      expect([...cookies.keys()].sort()).toEqual(["cid", "lg"]);
    });

    it("sends no language_code for a visitor without a language cookie", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
      const { access } = make_access(undefined);

      await run(access);

      expect(body_of(0)).not.toHaveProperty("language_code");
    });

    it("carries the page's language in the sync's own items PATCH, with the lines", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "c1", language_code: "en" }]);
      const { access, cookies } = make_access("c1", { lg: "en" });

      await run(access);

      expect(methods()).toEqual(["PATCH"]);
      expect(body_of(0)).toEqual({ items: [{ sku: "A", quantity: 2 }], currency_code: "EUR", language_code: "en" });
      expect(cookies.get("cid")).toBe("c1");
    });

    it("follows every switch of language, en to pl to en to pl, with one write each and nothing closed", async () => {
      fetch_method.mockResolvedValue([null, { cart_id: "c2" }]);
      const { access, cookies } = make_access("c2", { lg: "en" });

      for (const lg of ["en", "pl", "en", "pl"]) {
        cookies.set("lg", lg);
        await run(access);
      }

      expect(methods()).toEqual(["PATCH", "PATCH", "PATCH", "PATCH"]);
      expect([0, 1, 2, 3].map((call) => body_of(call).language_code)).toEqual(["en", "pl", "en", "pl"]);
      expect(cookies.get("cid")).toBe("c2");
    });

    it("makes one write per sync, however the backend answers: no loop when it keeps the old language", async () => {
      fetch_method.mockResolvedValue([null, { cart_id: "c3", language_code: "pl" }]);
      const { access } = make_access("c3", { lg: "en" });

      await run(access);

      expect(fetch_method).toHaveBeenCalledTimes(1);
    });

    it("sends the language also when the saved cart of a login is synced", async () => {
      // merge_cart_on_login leaves cid = the customer's cart; the next sync is the cart's only contact.
      fetch_method.mockResolvedValueOnce([null, { cart_id: "saved", language_code: "pl" }]);
      const { access, cookies } = make_access("saved", { lg: "en" });

      await run(access);

      expect(methods()).toEqual(["PATCH"]);
      expect(body_of(0).language_code).toBe("en");
      expect(cookies.get("cid")).toBe("saved");
    });
  });

  describe("order of writes", () => {
    const body_of = (call: number) => JSON.parse(fetch_method.mock.calls[call][1].body);

    it("sends the lines the local cart has when its turn comes, not those it was asked for", async () => {
      fetch_method.mockResolvedValue([null, { cart_id: "c1" }]);
      const { access } = make_access("c1");
      useCartStore.setState({ items });
      const asked_for_old_lines = cart_query(api, access, items, "EUR", "en", null);

      useCartStore.setState({ items: { A: { ...items.A, quantity: 5 } } });
      await asked_for_old_lines.queryFn();

      expect(body_of(0).items).toEqual([{ sku: "A", quantity: 5 }]);
    });

    it("never has two syncs in flight: the second starts after the first has answered", async () => {
      let answer_first: (value: unknown) => void = () => undefined;
      fetch_method
        .mockImplementationOnce(() => new Promise((resolve) => (answer_first = resolve)))
        .mockResolvedValue([null, { cart_id: "c1" }]);
      const { access } = make_access("c1");
      useCartStore.setState({ items });

      const first = cart_query(api, access, items, "EUR", "en", null).queryFn();
      const second = cart_query(api, access, items, "EUR", "en", "u1").queryFn();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fetch_method).toHaveBeenCalledTimes(1);

      answer_first([null, { cart_id: "c1" }]);
      await Promise.all([first, second]);
      expect(fetch_method).toHaveBeenCalledTimes(2);
    });
  });

  it("gives every write a timeout signal, so a stuck request ends and the queue goes on", async () => {
    fetch_method.mockResolvedValueOnce([{ status: 404, message: "Not found" }, null]).mockResolvedValueOnce([null, { cart_id: "n" }]);
    const { access } = make_access("old-cart");

    await run(access);

    expect(fetch_method.mock.calls.map(([, init]) => init.signal instanceof AbortSignal)).toEqual([true, true]);
  });

  describe("the cart id", () => {
    it("is written again after a successful PATCH, so an active cart keeps it past its 30 days", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "c1" }]);
      const { access } = make_access("c1");
      const set = vi.spyOn(access, "set" as never);

      await run(access);

      expect(set).toHaveBeenCalledWith("cid", "c1");
    });

    it("is not written back when the browser dropped or replaced it while the PATCH was on its way", async () => {
      const { access, cookies } = make_access("c1");
      fetch_method.mockImplementationOnce(async () => {
        cookies.delete("cid");
        return [null, { cart_id: "c1" }];
      });
      const set = vi.spyOn(access, "set" as never);

      await run(access);

      expect(set).not.toHaveBeenCalled();
      expect(cookies.has("cid")).toBe(false);
    });

    it("stays when closing the empty cart did not get through", async () => {
      fetch_method.mockResolvedValueOnce([{ message: "timeout" }, null]);
      const { access, cookies } = make_access("c1");
      useCartStore.setState({ items: {} });

      await expect(cart_query(api, access, {}, "EUR", "en", null).queryFn()).rejects.toThrow("timeout");

      expect(cookies.get("cid")).toBe("c1");
    });
  });
});
