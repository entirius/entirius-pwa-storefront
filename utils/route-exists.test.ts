// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import channels from "@/_CONFIG/channels.config.json";
import { clear_route_cache, is_app_route, localized_catalog_key, route_exists } from "./route-exists";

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

describe("is_app_route", () => {
  it("knows the pages of the newsletter mail, so the proxy does not answer them 404", () => {
    expect(is_app_route("newsletter")).toBe(true);
    expect(is_app_route("newsletter-archive")).toBe(false);
  });

  it("knows the cancel page of the back-in-stock mails", () => {
    expect(is_app_route("stock-alert")).toBe(true);
  });
});
