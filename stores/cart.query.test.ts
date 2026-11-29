// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { cart_query } from "./cart.query";
import type { CartItem } from "./cart.store";
import type { COOKIE_ACCESS } from "@/API/api";
import type { create_api } from "@/API/api.context";

const items: Record<string, CartItem> = {
  A: {
    sku: "A",
    name: "Product A",
    url_key: "a",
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

const run = (access: COOKIE_ACCESS) => {
  const query = cart_query(api, access, items, "EUR", null);
  return query.queryFn();
};

describe("cart_query", () => {
  beforeEach(() => fetch_method.mockReset());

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
    const calls = () => fetch_method.mock.calls.map(([route, init]) => `${init.method} ${route.split("/").filter(Boolean).pop()}`);
    const body_of = (call: number) => JSON.parse(fetch_method.mock.calls[call][1].body);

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

    it("patches a cart that answers in another language once, with only the page's, and closes nothing", async () => {
      fetch_method
        .mockResolvedValueOnce([null, { cart_id: "c1", language_code: "pl" }])
        .mockResolvedValueOnce([null, { cart_id: "c1", language_code: "en" }]);
      const { access, cookies } = make_access("c1", { lg: "en" });

      const cart = await run(access);

      expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["PATCH", "PATCH"]);
      expect(body_of(0)).not.toHaveProperty("language_code");
      expect(body_of(1)).toEqual({ language_code: "en" });
      expect(cookies.get("cid")).toBe("c1");
      expect(cart?.cart_id).toBe("c1");
    });

    it("waits for the sync's own write before the language patch, never two writes at once", async () => {
      let release: (value: unknown[]) => void = () => {};
      fetch_method
        .mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
        .mockResolvedValueOnce([null, { cart_id: "c2", language_code: "en" }]);
      const { access } = make_access("c2", { lg: "en" });

      const pending = run(access);
      await Promise.resolve();
      expect(fetch_method).toHaveBeenCalledTimes(1);
      release([null, { cart_id: "c2", language_code: "pl" }]);
      await pending;

      expect(fetch_method).toHaveBeenCalledTimes(2);
    });

    it("asks once per cart and language, also when the backend keeps answering the old one", async () => {
      fetch_method.mockResolvedValue([null, { cart_id: "c3", language_code: "pl" }]);
      const { access } = make_access("c3", { lg: "en" });

      await run(access);
      await run(access);

      // 1st run: sync + language; 2nd run: the sync only.
      expect(fetch_method.mock.calls.map(([, init]) => JSON.parse(init.body).language_code)).toEqual([undefined, "en", undefined]);
    });

    it("patches nothing more when the cart already answers in the page's language", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "c4", language_code: "en" }]);
      const { access } = make_access("c4", { lg: "en" });

      await run(access);

      expect(fetch_method).toHaveBeenCalledTimes(1);
    });

    it("sends nothing extra when the backend's cart has no language_code", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "c" }]);
      const { access } = make_access("c", { lg: "en" });

      await run(access);

      expect(fetch_method).toHaveBeenCalledTimes(1);
      expect(body_of(0)).not.toHaveProperty("language_code");
    });

    it("keeps the cart as it was when the language patch fails", async () => {
      fetch_method
        .mockResolvedValueOnce([null, { cart_id: "c5", language_code: "pl" }])
        .mockResolvedValueOnce([{ status: 400, message: "bad" }, undefined]);
      const { access, cookies } = make_access("c5", { lg: "en" });

      const cart = await run(access);

      expect(cart?.cart_id).toBe("c5");
      expect(cookies.get("cid")).toBe("c5");
      expect(calls().some((c) => c.startsWith("DELETE") || c.startsWith("POST"))).toBe(false);
    });

    it("adopts a saved cart after login by syncing its items and then its language, never closing or recreating it", async () => {
      // merge_cart_on_login leaves cid = the customer's cart; the next sync is the cart's only contact.
      fetch_method
        .mockResolvedValueOnce([null, { cart_id: "saved", language_code: "pl" }])
        .mockResolvedValueOnce([null, { cart_id: "saved", language_code: "en" }]);
      const { access, cookies } = make_access("saved", { lg: "en" });

      await run(access);

      expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["PATCH", "PATCH"]);
      expect(cookies.get("cid")).toBe("saved");
    });
  });
});
