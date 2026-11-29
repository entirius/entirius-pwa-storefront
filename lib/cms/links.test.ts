// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it, vi } from "vitest";
import { cms_links, resolve_cms_href } from "./links";

// The shop's country profiles: `default` (no prefix) and `pl`.
vi.mock("@/_CONFIG/countries.config.json", () => ({ default: { default: {}, pl: {} } }));

describe("resolve_cms_href", () => {
  it("maps the CMS internal link convention to storefront routes", () => {
    expect(resolve_cms_href("internal", "/p/zero-g-recliner")).toBe("/product/zero-g-recliner");
    expect(resolve_cms_href("internal", "/c/toys")).toBe("/catalog/toys");
    expect(resolve_cms_href("internal", "c/games")).toBe("/catalog/games");
    expect(resolve_cms_href("internal", "/c/")).toBe("/");
    expect(resolve_cms_href("internal", "/about-us")).toBe("/about-us");
  });

  it("keeps a whole shop path as it is: a product, a category, a page that starts with p or c", () => {
    expect(resolve_cms_href("internal", "/product/SC-ZIM-001")).toBe("/product/SC-ZIM-001");
    expect(resolve_cms_href("internal", "/catalog/zestawy")).toBe("/catalog/zestawy");
    expect(resolve_cms_href("internal", "product/SC-ZIM-001")).toBe("/product/SC-ZIM-001");
    expect(resolve_cms_href("internal", "/contact")).toBe("/contact");
    expect(resolve_cms_href("internal", "/pricing")).toBe("/pricing");
    expect(resolve_cms_href("internal", "/cart")).toBe("/cart");
    expect(resolve_cms_href("internal", "/products-info")).toBe("/products-info");
    expect(resolve_cms_href("internal", "/catalogue")).toBe("/catalogue");
  });

  it("keeps what follows the key: more segments, a query, a fragment", () => {
    expect(resolve_cms_href("internal", "/p/chair?variant=2#reviews")).toBe("/product/chair?variant=2#reviews");
    expect(resolve_cms_href("internal", "/catalog/toys?page=2")).toBe("/catalog/toys?page=2");
    expect(resolve_cms_href("internal", "/c/toys/")).toBe("/catalog/toys/");
  });

  it("drops the profile prefix, which <Link> adds back for the visitor's country", () => {
    expect(resolve_cms_href("internal", "/pl/product/SC-ZIM-001")).toBe("/product/SC-ZIM-001");
    expect(resolve_cms_href("internal", "/pl/catalog/zestawy")).toBe("/catalog/zestawy");
    expect(resolve_cms_href("internal", "/pl/p/chair")).toBe("/product/chair");
    expect(resolve_cms_href("internal", "/pl/c/toys")).toBe("/catalog/toys");
    expect(resolve_cms_href("internal", "pl/c/toys")).toBe("/catalog/toys");
    expect(resolve_cms_href("internal", "/pl/contact")).toBe("/contact");
    expect(resolve_cms_href("internal", "/pl")).toBe("/");
    expect(resolve_cms_href("internal", "/pl/")).toBe("/");
  });

  it("reads only a configured profile as a prefix", () => {
    expect(resolve_cms_href("internal", "/uk/contact")).toBe("/uk/contact");
    expect(resolve_cms_href("internal", "/plans")).toBe("/plans");
    expect(resolve_cms_href("internal", "/default/contact")).toBe("/default/contact");
  });

  it("leaves an absolute address untouched, whatever its type", () => {
    for (const url of ["https://example.com/p/x", "http://example.com/catalog/y", "//cdn.example.com/c/z", "mailto:a@b.pl", "tel:+48123456789", "#cookies"]) {
      expect(resolve_cms_href("internal", url)).toBe(url);
      expect(resolve_cms_href("external", url)).toBe(url);
    }
  });

  it("builds explicit targets", () => {
    expect(resolve_cms_href("catalog", "toys")).toBe("/catalog/toys");
    expect(resolve_cms_href("product", "zero-g-recliner")).toBe("/product/zero-g-recliner");
    expect(resolve_cms_href("cms", "about-us")).toBe("/about-us");
    expect(resolve_cms_href("external", "https://example.com")).toBe("https://example.com");
  });
});

describe("cms_links", () => {
  const keys = new Map([["catalog:zabawki", "toys"]]);

  it("resolves the editor's buttons to shop paths in the active language's url keys", () => {
    expect(
      cms_links(
        [
          { url: "/c/zabawki", label: "All toys", type: "internal" },
          { url: "about-us", label: "About", type: "cms", dye: "outline" },
          { url: "https://example.com", label: "Partner", type: "external" },
          { url: "#cookies", label: "Cookies", type: "external", dye: "unknown" },
        ],
        keys,
      ),
    ).toEqual([
      { label: "All toys", href: "/catalog/toys", external: false, new_tab: false, look: null },
      { label: "About", href: "/about-us", external: false, new_tab: false, look: "outline" },
      { label: "Partner", href: "https://example.com", external: true, new_tab: true, look: null },
      { label: "Cookies", href: "#cookies", external: true, new_tab: false, look: null },
    ]);
  });

  it("leaves out a button without a label or an address, and reads anything that is not a list as none", () => {
    expect(cms_links([{ url: "/c/games" }, { label: "Empty" }, null], keys)).toEqual([]);
    expect(cms_links(undefined, keys)).toEqual([]);
    expect(cms_links("nope", keys)).toEqual([]);
  });

  it("takes the active language's key for a whole path, with or without the profile prefix", () => {
    const rows = [
      { url: "/catalog/zabawki", label: "A", type: "internal" },
      { url: "/pl/catalog/zabawki", label: "B", type: "internal" },
      { url: "/pl/c/zabawki", label: "C", type: "internal" },
    ];
    expect(cms_links(rows, keys).map((link) => link.href)).toEqual(["/catalog/toys", "/catalog/toys", "/catalog/toys"]);
  });

  it("keeps an absolute address of an internal button off the shop", () => {
    const [link] = cms_links([{ url: "https://example.com/p/x", label: "Away", type: "internal" }], keys);
    expect(link.href).toBe("https://example.com/p/x");
  });

  it("reads a button without a type as the editor's internal link", () => {
    expect(cms_links([{ url: "/p/zero-g-recliner", label: "Buy" }], keys)[0].href).toBe("/product/zero-g-recliner");
  });
});
