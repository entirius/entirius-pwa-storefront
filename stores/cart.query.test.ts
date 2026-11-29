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
    const body_of = (call: number) => JSON.parse(fetch_method.mock.calls[call][1].body);

    it("creates the cart in the visitor's language and remembers it", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
      const { access, cookies } = make_access(undefined, { lg: "en" });

      await run(access);

      expect(body_of(0).language_code).toBe("en");
      expect(cookies.get("cid")).toBe("new-cart");
      expect(cookies.get("cl")).toBe("en");
    });

    it("sends no language_code for a visitor without a language cookie", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
      const { access, cookies } = make_access(undefined);

      await run(access);

      expect(body_of(0)).not.toHaveProperty("language_code");
      expect(cookies.has("cl")).toBe(false);
    });

    it("keeps patching a cart made in the visitor's language", async () => {
      fetch_method.mockResolvedValueOnce([null, { cart_id: "old-cart" }]);
      const { access } = make_access("old-cart", { lg: "en", cl: "en" });

      await run(access);

      expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["PATCH"]);
    });

    it("closes a cart made in another language and creates one in the new language with the same items", async () => {
      fetch_method
        .mockResolvedValueOnce([null, undefined])
        .mockResolvedValueOnce([null, { cart_id: "pl-cart" }]);
      const { access, cookies } = make_access("en-cart", { lg: "pl", cl: "en" });

      await run(access);

      expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["DELETE", "POST"]);
      expect(body_of(1)).toEqual({ items: [{ sku: "A", quantity: 2 }], currency_code: "EUR", language_code: "pl" });
      expect(cookies.get("cid")).toBe("pl-cart");
      expect(cookies.get("cl")).toBe("pl");
    });

    it("rebuilds a cart that does not say which language it was made in (made before the cookie)", async () => {
      fetch_method.mockResolvedValueOnce([null, undefined]).mockResolvedValueOnce([null, { cart_id: "new-cart" }]);
      const { access } = make_access("legacy-cart", { lg: "en" });

      await run(access);

      expect(fetch_method.mock.calls.map(([, init]) => init.method)).toEqual(["DELETE", "POST"]);
    });
  });
});
