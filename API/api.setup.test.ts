// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { afterEach, describe, expect, it, vi } from "vitest";
import { make_static_access } from "./access/api.static-access";
import { SESSION_REFRESH_PATH } from "@/lib/session";
import { create_api } from "./api.context";
import type { COOKIE_ACCESS } from "./api.d";
import {
  API_CART_ADDRESS_ROUTE,
  API_CART_DISCOUNTS_ROUTE,
  API_CART_ITEMS_ROUTE,
  API_CART_LATEST_ROUTE,
  API_CART_PAYMENT_ROUTE,
  API_CART_PAYMENT_SELECT_ROUTE,
  API_CART_ROUTE,
  API_CART_SHIPPING_ROUTE,
  API_CART_SHIPPING_SELECT_ROUTE,
  API_ORDER_AGREEMENTS_ROUTE,
  API_ROUTES_POLICY,
  API_USER_ADDRESSES_DEFAULTS_ROUTE,
  API_USER_ADDRESSES_ROUTE,
  API_USER_PROFILE_ROUTE,
  API_WISHLIST_PRODUCT_ROUTE,
  API_WISHLIST_ROUTE,
  API_CART_ORDERS_LIST_ROUTE,
  API_CART_ORDERS_ROUTE,
  API_CATEGORIES_ROUTE,
  API_CHECKOUT_COUNTRIES_ROUTE,
  API_CMS_BLOG_AUTHORS_ROUTE,
  API_CMS_FOOTER_ROUTE,
  API_PRODUCTS_ROUTE,
  API_STOCK_ROUTE,
  API_USER_PASSWORD_RESET_ROUTE,
  SHARED_CACHE_SECONDS,
} from "./api.routes";
import { end_session } from "./api.setup";

describe("FETCH_METHOD path placeholders", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a forged cookie value inside its path segment", async () => {
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async () => Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetch);
    const api = create_api(make_static_access({ channel: "../../admin", language: "en" }));
    await api.FETCH_METHOD(API_PRODUCTS_ROUTE, { querys: { page_size: "1" } });
    expect(String(fetch.mock.calls[0][0])).toContain("/api/matrix/v2/..%2F..%2Fadmin/products/?");
  });
});

describe("FETCH_METHOD shared cache", () => {
  afterEach(() => vi.unstubAllGlobals());

  type Init = RequestInit & { next?: { revalidate?: number } };
  const capture = () => {
    const fetch = vi.fn<(url: string | URL, init?: Init) => Promise<Response>>(async () => Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const shared = (init?: Init) => init?.next?.revalidate === SHARED_CACHE_SECONDS;

  it("caches an allowlisted GET under a URL that names the channel and the language", async () => {
    const fetch = capture();
    for (const [channel, language] of [["a", "pl"], ["a", "en"], ["b", "pl"]]) {
      await create_api(make_static_access({ channel, language })).FETCH_METHOD(API_CATEGORIES_ROUTE);
    }
    const urls = fetch.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toMatch(/\/matrix\/v2\/a\/categories\/\?.*language=pl/);
    expect(urls[1]).toMatch(/\/matrix\/v2\/a\/categories\/\?.*language=en/);
    expect(urls[2]).toMatch(/\/matrix\/v2\/b\/categories\/\?.*language=pl/);
    expect(new Set(urls).size).toBe(3);
    expect(fetch.mock.calls.every(([, init]) => shared(init))).toBe(true);
  });

  it("caches the CMS footer", async () => {
    const fetch = capture();
    await create_api(make_static_access({})).FETCH_METHOD(API_CMS_FOOTER_ROUTE);
    expect(shared(fetch.mock.calls[0][1])).toBe(true);
  });

  it("never caches a route outside the allowlist", async () => {
    const fetch = capture();
    const api = create_api(make_static_access({ channel: "a", language: "pl" }));
    for (const route of [API_PRODUCTS_ROUTE, API_STOCK_ROUTE, API_CART_LATEST_ROUTE, API_CHECKOUT_COUNTRIES_ROUTE]) {
      await api.FETCH_METHOD(route);
    }
    expect(fetch.mock.calls.length).toBe(4);
    expect(fetch.mock.calls.some(([, init]) => init?.next)).toBe(false);
  });

  it("never caches an allowlisted route asked with credentials, another method or a cache mode", async () => {
    const fetch = capture();
    const api = create_api(make_static_access({ channel: "a", language: "pl" }));
    await api.FETCH_METHOD(API_CATEGORIES_ROUTE, { headers: { Authorization: "Bearer t" } });
    await api.FETCH_METHOD(API_CATEGORIES_ROUTE, { headers: { Cookie: "at=t" } });
    await api.FETCH_METHOD(API_CATEGORIES_ROUTE, { method: "POST" });
    await api.FETCH_METHOD(API_CATEGORIES_ROUTE, { cache: "no-store" });
    expect(fetch.mock.calls.some(([, init]) => init?.next)).toBe(false);
  });
});

describe("FETCH_METHOD suffix", () => {
  afterEach(() => vi.unstubAllGlobals());

  type Init = RequestInit & { headers?: Record<string, string>; next?: { revalidate?: number } };
  const capture = () => {
    const fetch = vi.fn<(url: string | URL, init?: Init) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const api = () => create_api(make_static_access({ channel: "a", language: "pl" }));

  it("appends the call's segments after the route, each encoded as one segment, under the route's policy", async () => {
    const fetch = capture();
    await api().FETCH_METHOD(API_USER_PASSWORD_RESET_ROUTE, { method: "POST", suffix: ["k/../x y"] });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toMatch(/\/customer\/password\/reset\/k%2F..%2Fx%20y\/$/);
    expect(init?.headers?.["Content-Type"]).toBe("application/json");
  });

  it("joins several segments and keeps the route's default query", async () => {
    const fetch = capture();
    await api().FETCH_METHOD(API_PRODUCTS_ROUTE, { suffix: ["item", "variants"] });
    expect(String(fetch.mock.calls[0][0])).toMatch(/\/matrix\/v2\/a\/products\/item\/variants\/\?.*language=pl/);
  });

  it("caches a shared route per segment", async () => {
    const fetch = capture();
    await api().FETCH_METHOD(API_CMS_BLOG_AUTHORS_ROUTE, { suffix: ["anna"] });
    await api().FETCH_METHOD(API_CMS_BLOG_AUTHORS_ROUTE, { suffix: ["jan"] });
    const urls = fetch.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toMatch(/\/authors\/anna\/\?channel=a$/);
    expect(urls[1]).toMatch(/\/authors\/jan\/\?channel=a$/);
    expect(fetch.mock.calls.every(([, init]) => init?.next?.revalidate === SHARED_CACHE_SECONDS)).toBe(true);
  });

  it("fails an empty segment instead of asking the route itself (the order list for an order)", async () => {
    const fetch = capture();
    const [error] = await api().FETCH_METHOD(API_CART_ORDERS_ROUTE, { suffix: [""] });
    expect(error?.message).toBe("empty-route-suffix");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("token refresh around a logout", () => {
  afterEach(() => vi.unstubAllGlobals());

  // In the browser a 401 refreshes through /session/refresh; the order list is one of the routes that do.
  const browser = () => {
    vi.stubGlobal("window", {});
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async (url) =>
      String(url) === SESSION_REFRESH_PATH ? Response.json({ ok: true }) : new Response(null, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetch);
    const refreshes = () => fetch.mock.calls.filter(([url]) => String(url) === SESSION_REFRESH_PATH).length;
    return { api: create_api(make_static_access({ channel: "a", language: "en" })), refreshes };
  };

  it("does not refresh on a 401 while the session ends", async () => {
    const { api, refreshes } = browser();
    let failed: unknown;
    await end_session(async () => {
      [failed] = await api.FETCH_METHOD(API_CART_ORDERS_LIST_ROUTE);
    });
    expect(refreshes()).toBe(0);
    expect(failed).toMatchObject({ message: "session-ending" });
  });

  it("refreshes on a 401 again once the logout is over, also after a failed one", async () => {
    const { api, refreshes } = browser();
    await end_session(async () => {
      throw new Error("logout failed");
    }).catch(() => undefined);
    await api.FETCH_METHOD(API_CART_ORDERS_LIST_ROUTE);
    expect(refreshes()).toBe(1);
  });
});

describe("FETCH_METHOD customer credentials", () => {
  afterEach(() => vi.unstubAllGlobals());

  type Init = RequestInit & { headers?: Record<string, string> };
  const capture = () => {
    const fetch = vi.fn<(url: string | URL, init?: Init) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const cookies = (values: Record<string, string>): COOKIE_ACCESS => ({ get: (name) => values[name] ?? null });
  const signed_in = { ch: "a", lg: "pl", cid: "cart1", uid: "7", ch_key: "k", at: "tok123" };
  const guest = { ch: "a", lg: "pl", cid: "cart1", ch_key: "k" };

  // Every route a signed-in customer calls with their token: the cart, its mutations, orders, the address book.
  const customer_routes = [
    API_CART_ROUTE,
    API_CART_ITEMS_ROUTE,
    API_CART_DISCOUNTS_ROUTE,
    API_CART_ADDRESS_ROUTE,
    API_CART_SHIPPING_ROUTE,
    API_CART_SHIPPING_SELECT_ROUTE,
    API_CART_PAYMENT_ROUTE,
    API_CART_PAYMENT_SELECT_ROUTE,
    API_CART_ORDERS_ROUTE,
    API_CART_ORDERS_LIST_ROUTE,
    API_ORDER_AGREEMENTS_ROUTE,
    API_USER_PROFILE_ROUTE,
    API_USER_ADDRESSES_ROUTE,
    API_USER_ADDRESSES_DEFAULTS_ROUTE,
    API_WISHLIST_ROUTE,
    API_WISHLIST_PRODUCT_ROUTE,
  ];

  it.each(customer_routes)("%s sends the signed-in token as a Bearer", async (route) => {
    const fetch = capture();
    await create_api(cookies(signed_in)).FETCH_METHOD(route, { method: "PATCH" });
    expect(fetch.mock.calls[0][1]?.headers?.Authorization).toBe("Bearer tok123");
  });

  it.each(customer_routes)("%s sends no Authorization header for a guest", async (route) => {
    const fetch = capture();
    const [error] = await create_api(cookies(guest)).FETCH_METHOD(route, { method: "PATCH" });
    if (error) return expect(error.message).toMatch(/missing-route-param/);
    const headers = fetch.mock.calls[0][1]?.headers ?? {};
    expect(Object.keys(headers).map((name) => name.toLowerCase())).not.toContain("authorization");
  });

  it("refreshes the token and retries when selecting a shipping method answers 401", async () => {
    vi.stubGlobal("window", {});
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async (url) =>
      String(url) === SESSION_REFRESH_PATH ? Response.json({ ok: true }) : new Response(null, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetch);
    await create_api(cookies(signed_in)).FETCH_METHOD(API_CART_SHIPPING_SELECT_ROUTE, { method: "PATCH" });
    vi.unstubAllGlobals();
    expect(fetch.mock.calls.filter(([url]) => String(url) === SESSION_REFRESH_PATH)).toHaveLength(1);
  });

  it("sends a header pair's value as it is: the Bearer comes from the refresh policy, not from the pair", async () => {
    const fetch = capture();
    const policy = API_ROUTES_POLICY[API_CART_SHIPPING_SELECT_ROUTE] as { refresh_on?: number[] };
    const refresh_on = policy.refresh_on;
    delete policy.refresh_on;
    try {
      await create_api(cookies(signed_in)).FETCH_METHOD(API_CART_SHIPPING_SELECT_ROUTE, { method: "PATCH" });
    } finally {
      policy.refresh_on = refresh_on;
    }
    expect(fetch.mock.calls[0][1]?.headers?.Authorization).toBe("tok123");
  });

  it("sends no header for a pair whose value is empty, whatever the header", async () => {
    const fetch = capture();
    await create_api(cookies({ ...guest, ch_key: "" })).FETCH_METHOD(API_CART_SHIPPING_ROUTE);
    const headers = fetch.mock.calls[0][1]?.headers ?? {};
    expect(Object.keys(headers).map((name) => name.toLowerCase())).not.toContain("x-api-key");
  });

  it("sends no Authorization header for an access token cookie that is empty", async () => {
    const fetch = capture();
    for (const route of customer_routes) {
      fetch.mockClear();
      await create_api(cookies({ ...signed_in, at: "" })).FETCH_METHOD(route, { method: "PATCH" });
      const headers = fetch.mock.calls[0]?.[1]?.headers ?? {};
      expect(Object.keys(headers).map((name) => name.toLowerCase()), route).not.toContain("authorization");
    }
  });

  it("sends no language query for a visitor without a language, instead of language=null", async () => {
    const fetch = capture();
    await create_api(cookies({ ch: "a", cid: "c1", ch_key: "k" })).FETCH_METHOD(API_CART_SHIPPING_ROUTE);
    await create_api(cookies({ ch: "a", cid: "c1", ch_key: "k", lg: "en" })).FETCH_METHOD(API_CART_PAYMENT_ROUTE);
    expect(String(fetch.mock.calls[0][0])).not.toContain("language");
    expect(String(fetch.mock.calls[1][0])).toMatch(/payment-methods\/\?language=en$/);
  });

  // A route that asks for the token without `refresh_on` would send it raw (the shipping selection did until 0.1.0).
  it("sends the token as a Bearer on every route that asks for it", async () => {
    const fetch = capture();
    for (const [route, policy] of Object.entries(API_ROUTES_POLICY) as [string, { default_headers?: unknown[] }][]) {
      const asks_token = policy.default_headers?.some(
        (item) => Array.isArray(item) && item[0] === "Authorization",
      );
      if (!asks_token) continue;
      fetch.mockClear();
      await create_api(cookies(signed_in)).FETCH_METHOD(route);
      expect(fetch.mock.calls[0][1]?.headers?.Authorization, route).toBe("Bearer tok123");
    }
  });
});
