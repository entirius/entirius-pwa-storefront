// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import channels from "@/_CONFIG/channels.config.json";
import {
  blog_page_exists,
  catalog_page_exists,
  clear_route_cache,
  is_app_route,
  localized_catalog_key,
  route_exists,
} from "./route-exists";

// A channel the shop is configured for: route_exists only asks the API about those.
const [CHANNEL] = Object.keys(channels);
const CTX = { channel: CHANNEL, language: "en", currency: "eur", country: "default" };

const answer = (results: unknown[], status = 200) =>
  vi.fn<(url: string | URL) => Promise<Response>>(
    async () => new Response(JSON.stringify({ results }), { status, headers: { "content-type": "application/json" } }),
  );

describe("route_exists", () => {
  beforeEach(() => clear_route_cache());
  afterEach(() => vi.unstubAllGlobals());

  it("asks the API for a non-ASCII url_key encoded once, with the request's profile", async () => {
    const fetch = answer([{ sku: "A" }]);
    vi.stubGlobal("fetch", fetch);
    expect(await route_exists(["product", "rega%C5%82-1"], CTX)).toBe(true);
    const url = String(fetch.mock.calls[0][0]);
    expect(url).toContain(`/api/matrix/v2/${CHANNEL}/products/?`);
    expect(url).toContain("url_key=rega%C5%82-1");
    expect(url).toContain("language=en");
  });

  it("answers false for a key the API does not know", async () => {
    vi.stubGlobal("fetch", answer([]));
    expect(await route_exists(["product", "missing"], CTX)).toBe(false);
    vi.stubGlobal("fetch", answer([], 404));
    expect(await route_exists(["catalog", "missing"], CTX)).toBe(false);
  });

  it("finds a blog post by its route in this channel, any language", async () => {
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async () => Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetch);
    expect(await route_exists(["blog", "missing-post"], CTX)).toBe(false);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.pathname).toBe("/api/contentdb/v1/published/blog-post/");
    expect(url.searchParams.get("routes")).toBe("missing-post");
    expect(url.searchParams.get("channel")).toBe(CHANNEL);
    expect(url.searchParams.has("language")).toBe(false);
  });

  it("asks for a blog author by slug, and leaves the blog list to the page", async () => {
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    expect(await route_exists(["blog", "authors", "nobody"], CTX)).toBe(false);
    expect(new URL(String(fetch.mock.calls[0][0])).pathname).toBe("/api/contentdb/v1/authors/nobody/");
    expect(await route_exists(["blog"], CTX)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("finds a CMS page at its route as a static page or else as a legal page", async () => {
    const pages = (legal: unknown[]) =>
      vi.fn<(url: string | URL) => Promise<Response>>(async (url) => {
        const path = new URL(String(url)).pathname;
        return Response.json({ data: path.endsWith("/legal-page/") ? legal : [] });
      });
    const fetch = pages([{ uid: "terms" }]);
    vi.stubGlobal("fetch", fetch);
    expect(await route_exists(["regulamin"], CTX)).toBe(true);
    const paths = fetch.mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(paths).toEqual(["/api/contentdb/v1/published/static-page/", "/api/contentdb/v1/published/legal-page/"]);
    vi.stubGlobal("fetch", pages([]));
    expect(await route_exists(["missing-page"], CTX)).toBe(false);
  });

  it("counts API trouble as existing", async () => {
    vi.stubGlobal("fetch", answer([], 500));
    expect(await route_exists(["product", "a"], CTX)).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("timeout", "TimeoutError"))));
    expect(await route_exists(["product", "b"], CTX)).toBe(true);
  });

  it("leaves a malformed escape and an unknown channel to the page", async () => {
    const fetch = answer([]);
    vi.stubGlobal("fetch", fetch);
    expect(await route_exists(["product", "bad%E0%A4%A"], CTX)).toBe(true);
    expect(await route_exists(["product", "x"], { ...CTX, channel: "../../admin" })).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shares one lookup between concurrent asks and caches the answer", async () => {
    const fetch = answer([]);
    vi.stubGlobal("fetch", fetch);
    const both = await Promise.all([route_exists(["product", "same"], CTX), route_exists(["product", "same"], CTX)]);
    expect(both).toEqual([false, false]);
    expect(await route_exists(["product", "same"], CTX)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps at most 1000 answers, dropping the oldest", async () => {
    const fetch = answer([]);
    vi.stubGlobal("fetch", fetch);
    for (let i = 0; i <= 1000; i++) await route_exists(["product", `p${i}`], CTX);
    expect(fetch).toHaveBeenCalledTimes(1001);
    await route_exists(["product", "p1000"], CTX); // newest: cached
    expect(fetch).toHaveBeenCalledTimes(1001);
    await route_exists(["product", "p0"], CTX); // oldest: dropped, asked again
    expect(fetch).toHaveBeenCalledTimes(1002);
  });

  it("knows the active language's key of a category written in another language", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        const language = new URL(String(url)).searchParams.get("language");
        const hit = language === "en" ? [{ url_key: "toys", url_keys: { en: "toys", pl: "zabawki" } }] : [];
        return Response.json({ results: hit });
      }),
    );
    expect(await localized_catalog_key(["catalog", "toys"], { ...CTX, language: "pl" })).toBe("zabawki");
    expect(await localized_catalog_key(["catalog", "toys"], { ...CTX, language: "en" })).toBeNull();
    expect(await localized_catalog_key(["product", "toys"], { ...CTX, language: "pl" })).toBeNull();
  });
});

describe("catalog_page_exists", () => {
  beforeEach(() => clear_route_cache());
  afterEach(() => vi.unstubAllGlobals());

  // The category exists; its listing has `products` on the asked page.
  const listing = (products: unknown[], status = 200) =>
    vi.fn<(url: string | URL) => Promise<Response>>(async (url) => {
      if (!new URL(String(url)).pathname.endsWith("/products/")) return Response.json({ results: [{ url_key: "sets" }] });
      return new Response(JSON.stringify({ results: products, has_next_page: false }), { status });
    });
  const product_calls = (fetch: ReturnType<typeof listing>) =>
    fetch.mock.calls.map(([url]) => new URL(String(url))).filter((url) => url.pathname.endsWith("/products/"));
  const search = (query: string) => new URLSearchParams(query);

  it("answers false for a page past the last one: the page's query for its first item alone", async () => {
    const fetch = listing([]);
    vi.stubGlobal("fetch", fetch);
    expect(await catalog_page_exists(["catalog", "sets"], search("page=9&q_color=red&q_color=blue&utm=x"), CTX)).toBe(false);
    const [url] = product_calls(fetch);
    expect(url.pathname).toBe(`/api/matrix/v2/${CHANNEL}/products/`);
    expect(url.searchParams.get("category")).toBe("sets");
    expect(url.searchParams.get("page")).toBe("129"); // (9 - 1) * 16 + 1
    expect(url.searchParams.get("page_size")).toBe("1");
    expect(url.searchParams.getAll("q_color")).toEqual(["red", "blue"]);
    expect(url.searchParams.get("language")).toBe("en");
    expect(url.searchParams.has("utm")).toBe(false);
    expect(url.searchParams.has("include")).toBe(false);
  });

  it("answers true for a page with products, with the request's page size", async () => {
    const fetch = listing([{ sku: "A" }]);
    vi.stubGlobal("fetch", fetch);
    expect(await catalog_page_exists(["catalog", "sets"], search("page=2&limit=32"), CTX)).toBe(true);
    expect(product_calls(fetch)[0].searchParams.get("page")).toBe("33"); // (2 - 1) * 32 + 1
  });

  it("does not ask for page 1, no page, a page number the page reads as 1, or a page size it cannot place", async () => {
    const fetch = listing([]);
    vi.stubGlobal("fetch", fetch);
    for (const query of ["", "page=1", "page=abc", "page=0", "page=", "page=3&limit=abc", "page=3&limit=0", "page=3&limit=101"]) {
      expect(await catalog_page_exists(["catalog", "sets"], search(query), CTX), query).toBe(true);
    }
    expect(product_calls(fetch)).toHaveLength(0);
  });

  it("leaves other addresses and a missing category alone", async () => {
    const fetch = vi.fn<(url: string | URL) => Promise<Response>>(async () => Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetch);
    expect(await catalog_page_exists(["search"], search("page=9"), CTX)).toBe(true);
    expect(await catalog_page_exists(["catalog", "missing"], search("page=9"), CTX)).toBe(true);
    expect(product_calls(fetch)).toHaveLength(0);
  });

  it("counts API trouble as existing: only an empty list is a missing page", async () => {
    for (const status of [400, 404, 500]) {
      clear_route_cache();
      vi.stubGlobal("fetch", listing([], status));
      expect(await catalog_page_exists(["catalog", "sets"], search("page=3"), CTX), String(status)).toBe(true);
    }
    clear_route_cache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        Response.json(new URL(String(url)).pathname.endsWith("/products/") ? { data: [] } : { results: [{ url_key: "sets" }] }),
      ),
    );
    expect(await catalog_page_exists(["catalog", "sets"], search("page=3"), CTX)).toBe(true);
    clear_route_cache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        new URL(String(url)).pathname.endsWith("/products/")
          ? Promise.reject(new DOMException("timeout", "TimeoutError"))
          : Response.json({ results: [{ url_key: "sets" }] }),
      ),
    );
    expect(await catalog_page_exists(["catalog", "sets"], search("page=3"), CTX)).toBe(true);
  });

  it("reads the first value of a repeated page or limit, as the page does", async () => {
    const fetch = listing([]);
    vi.stubGlobal("fetch", fetch);
    expect(await catalog_page_exists(["catalog", "sets"], search("page=2&page=999&limit=32&limit=7"), CTX)).toBe(false);
    expect(product_calls(fetch)[0].searchParams.get("page")).toBe("33"); // (2 - 1) * 32 + 1
  });

  it("keeps one cache entry whatever the order of the params", async () => {
    const fetch = listing([]);
    vi.stubGlobal("fetch", fetch);
    await catalog_page_exists(["catalog", "sets"], search("page=5&r_price=0&q_color=red"), CTX);
    await catalog_page_exists(["catalog", "sets"], search("q_color=red&r_price=0&page=5"), CTX);
    expect(product_calls(fetch)).toHaveLength(1);
  });

  it("caches the answer per page, filters and profile", async () => {
    const fetch = listing([]);
    vi.stubGlobal("fetch", fetch);
    await catalog_page_exists(["catalog", "sets"], search("page=5"), CTX);
    await catalog_page_exists(["catalog", "sets"], search("page=5"), CTX);
    expect(product_calls(fetch)).toHaveLength(1);
    await catalog_page_exists(["catalog", "sets"], search("page=5&r_price=0&r_price=50"), CTX);
    await catalog_page_exists(["catalog", "sets"], search("page=5"), { ...CTX, language: "pl" });
    expect(product_calls(fetch)).toHaveLength(3);
  });
});

describe("blog_page_exists", () => {
  beforeEach(() => clear_route_cache());
  afterEach(() => vi.unstubAllGlobals());

  // contentdb's blog-post list: `posts` on the asked page, or its 404 for a page past the last one.
  const posts = (rows: unknown[], status = 200) =>
    vi.fn<(url: string | URL) => Promise<Response>>(async () =>
      status === 200
        ? Response.json({ data: rows, pagination: { page: 1, limit: 1, pages: rows.length, records: rows.length } })
        : Response.json({ meta: { status_code: status }, data: { detail: "Not found." } }, { status }),
    );
  const urls = (fetch: ReturnType<typeof posts>) => fetch.mock.calls.map(([url]) => new URL(String(url)));
  const search = (query: string) => new URLSearchParams(query);

  it("answers false for a page of the list past the last one: the page's query for its first post alone", async () => {
    const fetch = posts([], 404);
    vi.stubGlobal("fetch", fetch);
    expect(await blog_page_exists(["blog"], search("page=5&category_url_key=%20tech%20&category_url_key=x&utm=y"), CTX)).toBe(
      false,
    );
    const [url] = urls(fetch);
    expect(url.pathname).toBe("/api/contentdb/v1/published/blog-post/");
    expect(url.searchParams.get("channel")).toBe(CHANNEL);
    expect(url.searchParams.get("language")).toBe("en");
    expect(url.searchParams.get("page")).toBe("37"); // (5 - 1) * 9 + 1
    expect(url.searchParams.get("limit")).toBe("1");
    expect(url.searchParams.get("category_url_key")).toBe("tech");
    expect(url.searchParams.has("author")).toBe(false);
    expect(url.searchParams.has("utm")).toBe(false);
  });

  it("asks an author's page with the author's slug, decoded once, and no category", async () => {
    const fetch = posts([], 404);
    vi.stubGlobal("fetch", fetch);
    expect(await blog_page_exists(["blog", "authors", "anna-%C5%BC"], search("page=2&category_url_key=tech"), CTX)).toBe(
      false,
    );
    const [url] = urls(fetch);
    expect(url.searchParams.get("author")).toBe("anna-ż");
    expect(url.searchParams.get("page")).toBe("10"); // (2 - 1) * 9 + 1
    expect(url.searchParams.has("category_url_key")).toBe(false);
  });

  it("answers true for a page with a post", async () => {
    vi.stubGlobal("fetch", posts([{ uid: "a" }]));
    expect(await blog_page_exists(["blog"], search("page=2"), CTX)).toBe(true);
    expect(await blog_page_exists(["blog", "authors", "anna"], search("page=2"), CTX)).toBe(true);
  });

  it("reads the language as the page does: lower case, a language without messages as the default", async () => {
    const fetch = posts([{ uid: "a" }]);
    vi.stubGlobal("fetch", fetch);
    await blog_page_exists(["blog"], search("page=2"), { ...CTX, language: "PL" });
    await blog_page_exists(["blog"], search("page=3"), { ...CTX, language: "xx" });
    await blog_page_exists(["blog"], search("page=4"), { ...CTX, language: null });
    expect(urls(fetch).map((url) => url.searchParams.get("language"))).toEqual(["pl", "en", "en"]);
  });

  it("answers false without asking for a page number the page cannot read", async () => {
    const fetch = posts([]);
    vi.stubGlobal("fetch", fetch);
    for (const query of ["page=abc", "page=0", "page=-1", "page=2.5"]) {
      expect(await blog_page_exists(["blog"], search(query), CTX), query).toBe(false);
      expect(await blog_page_exists(["blog", "authors", "anna"], search(query), CTX), query).toBe(false);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not ask for the first page, nor for other addresses", async () => {
    const fetch = posts([], 404);
    vi.stubGlobal("fetch", fetch);
    for (const query of ["", "page=1", "page="]) {
      expect(await blog_page_exists(["blog"], search(query), CTX), query).toBe(true);
    }
    for (const segments of [["blog", "a-post"], ["blog", "authors"], ["blog", "authors", "anna", "x"], ["catalog", "sets"], []]) {
      expect(await blog_page_exists(segments, search("page=9"), CTX), segments.join("/")).toBe(true);
    }
    expect(await blog_page_exists(["blog", "authors", "%E0%A4%A"], search("page=9"), CTX)).toBe(true);
    expect(await blog_page_exists(["blog"], search("page=9"), { ...CTX, channel: "not-a-channel" })).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("counts API trouble as existing: only a 404 or an empty list is a missing page", async () => {
    for (const status of [400, 500, 503]) {
      clear_route_cache();
      vi.stubGlobal("fetch", posts([], status));
      expect(await blog_page_exists(["blog"], search("page=3"), CTX), String(status)).toBe(true);
    }
    clear_route_cache();
    vi.stubGlobal("fetch", posts([]));
    expect(await blog_page_exists(["blog"], search("page=3"), CTX)).toBe(false);
    clear_route_cache();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [] })));
    expect(await blog_page_exists(["blog"], search("page=3"), CTX)).toBe(true);
    clear_route_cache();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("timeout", "TimeoutError"))));
    expect(await blog_page_exists(["blog"], search("page=3"), CTX)).toBe(true);
  });

  it("caches the answer per page, category, author and language", async () => {
    const fetch = posts([], 404);
    vi.stubGlobal("fetch", fetch);
    await blog_page_exists(["blog"], search("page=5"), CTX);
    await blog_page_exists(["blog"], search("page=5"), CTX);
    expect(fetch).toHaveBeenCalledTimes(1);
    await blog_page_exists(["blog"], search("page=5&category_url_key=tech"), CTX);
    await blog_page_exists(["blog", "authors", "anna"], search("page=5"), CTX);
    await blog_page_exists(["blog"], search("page=5"), { ...CTX, language: "pl" });
    await blog_page_exists(["blog"], search("page=6"), CTX);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

describe("is_app_route", () => {
  it("knows the pages of the newsletter mail, so the proxy does not answer them 404", () => {
    expect(is_app_route("newsletter")).toBe(true);
    expect(is_app_route("newsletter-archive")).toBe(false);
  });

  it("knows the cancel page of the back-in-stock mails", () => {
    expect(is_app_route("stock-alert")).toBe(true);
  });
});
