// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import proxy from "./proxy";

const page_exists = vi.hoisted(() => vi.fn<(segments: string[], search: URLSearchParams) => Promise<boolean>>(async () => true));
const blog_page_exists = vi.hoisted(() =>
  vi.fn<(segments: string[], search: URLSearchParams) => Promise<boolean>>(async () => true),
);
vi.mock("@/utils/route-exists", () => ({
  route_exists: async () => true,
  localized_catalog_key: async () => null,
  catalog_page_exists: page_exists,
  blog_page_exists: blog_page_exists,
}));

const request = (path: string, cookie: string) =>
  new NextRequest(`http://localhost:3100${path}`, { headers: { cookie } });

describe("proxy", () => {
  // A response that echoed the cart id its request carried would bring back an id the browser dropped (logout) or
  // replaced (merge at login) while the request was in flight: the prefetches of a page's links are.
  it("never sets the cart id cookie: the browser owns it", async () => {
    for (const path of ["/", "/cart", "/catalog/sets", "/profile"]) {
      const response = await proxy(request(path, "cid=cart-1; at=token"));
      expect(response.cookies.get("cid"), path).toBeUndefined();
      expect(response.headers.get("set-cookie") ?? "", path).not.toContain("cid=");
    }
  });

  it("still sets the cookies the server owns", async () => {
    const response = await proxy(request("/cart", "cid=cart-1"));
    expect(response.cookies.get("ch")).toBeDefined();
    expect(response.cookies.get("lg")).toBeDefined();
  });

  it("answers a catalog page past the last one with the not-found route and 404, documents only", async () => {
    page_exists.mockResolvedValueOnce(false);
    const response = await proxy(request("/catalog/sets?page=9", ""));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-middleware-rewrite")).toContain("/not-found-route");
    expect(page_exists.mock.lastCall?.[1].get("page")).toBe("9");

    page_exists.mockClear();
    const rsc = new NextRequest("http://localhost:3100/catalog/sets?page=9", { headers: { rsc: "1" } });
    expect((await proxy(rsc)).status).toBe(200);
    expect(page_exists).not.toHaveBeenCalled();
  });

  it("answers a blog page past the last one with the not-found route and 404, documents only", async () => {
    blog_page_exists.mockResolvedValueOnce(false);
    const response = await proxy(request("/pl/blog?page=5", ""));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-middleware-rewrite")).toContain("/pl/not-found-route");
    expect(blog_page_exists.mock.lastCall?.[0]).toEqual(["blog"]);
    expect(blog_page_exists.mock.lastCall?.[1].get("page")).toBe("5");

    blog_page_exists.mockClear();
    const rsc = new NextRequest("http://localhost:3100/blog?page=5", { headers: { rsc: "1" } });
    expect((await proxy(rsc)).status).toBe(200);
    expect(blog_page_exists).not.toHaveBeenCalled();
  });

  describe("the channel's keys (ch_key, cf_key, nl_key, ag_key, sa_key)", () => {
    it("writes the checkout key a request lacks", async () => {
      const response = await proxy(request("/cart", ""));
      expect(response.cookies.get("ch_key")?.value).toBeTruthy();
    });

    // A response of the previous channel, in flight while the browser moved on, must not leave the new `ch` with its
    // keys: like `ch`, a key is written only where the request holds another value.
    it("leaves a key alone when the request holds it", async () => {
      const first = await proxy(request("/cart", ""));
      const ch = first.cookies.get("ch")?.value;
      const key = first.cookies.get("ch_key")?.value;
      const response = await proxy(request("/cart", `ch=${ch}; ch_key=${key}`));
      expect(response.cookies.get("ch_key")).toBeUndefined();
      expect(response.headers.get("set-cookie") ?? "").not.toContain("ch_key=");
    });

    it("replaces a key of another channel", async () => {
      const first = await proxy(request("/cart", ""));
      const ch = first.cookies.get("ch")?.value;
      const response = await proxy(request("/cart", `ch=${ch}; ch_key=another-channels-key`));
      expect(response.cookies.get("ch_key")?.value).toBe(first.cookies.get("ch_key")?.value);
    });

  });

  describe("the visitor's choices (ct, lg, cr, ch)", () => {
    const CHOICES = ["ct", "lg", "cr", "ch"];
    const decided = async () => {
      const first = await proxy(request("/cart", ""));
      return Object.fromEntries(CHOICES.map((name) => [name, first.cookies.get(name)?.value]));
    };
    const header = (values: Record<string, string | undefined>) =>
      Object.entries(values).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("; ");

    it("writes a missing one, with the attributes of the browser's own writes", async () => {
      const first = await proxy(request("/cart", ""));
      for (const name of ["lg", "cr", "ch"]) {
        const cookie = first.cookies.get(name);
        expect(cookie, name).toMatchObject({ path: "/", maxAge: 60 * 60 * 24 * 30, secure: true, sameSite: "lax" });
      }
    });

    it("leaves the browser's cookie alone when it holds what the proxy would decide", async () => {
      const response = await proxy(request("/cart", header(await decided())));
      for (const name of CHOICES) expect(response.cookies.get(name), name).toBeUndefined();
    });

    it("does not bring back the old value from a response that was in flight during a switch", async () => {
      // The request left with the old language; the browser has since switched, and the response must not say so.
      const { lg } = await decided();
      const response = await proxy(request("/cart", header({ ...(await decided()), lg })));
      expect(response.cookies.get("lg")).toBeUndefined();
    });

    it("corrects a value the profile does not offer", async () => {
      const { lg } = await decided();
      const response = await proxy(request("/cart", `lg=xx; cr=xxx`));
      expect(response.cookies.get("lg")?.value).toBe(lg);
      expect(response.cookies.get("cr")?.value).toBeDefined();
    });

    it("no longer touches the theme cookie", async () => {
      const response = await proxy(request("/cart", "th=dark"));
      expect(response.cookies.get("th")).toBeUndefined();
    });
  });
});
