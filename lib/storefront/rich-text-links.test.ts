// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it } from "vitest";
import { client_route, type LinkClick } from "./rich-text-links";

const HERE = { origin: "https://shop.example", pathname: "/pl/terms", search: "" };
const click = (extra: Partial<LinkClick>): LinkClick => ({
  href: "https://shop.example/pl/shipping",
  target: "",
  download: false,
  button: 0,
  modified: false,
  in_rich_text: true,
  ...extra,
});

describe("client_route", () => {
  it("takes a plain click on a shop link in rich text to its path, query and fragment", () => {
    expect(client_route(click({}), HERE)).toBe("/pl/shipping");
    expect(client_route(click({ href: "https://shop.example/pl/product/x?variant=SC-1#reviews" }), HERE)).toBe(
      "/pl/product/x?variant=SC-1#reviews",
    );
    expect(client_route(click({ target: "_self" }), HERE)).toBe("/pl/shipping");
  });

  it.each<[string, Partial<LinkClick>]>([
    ["a link outside rich text (a <Link> handles itself)", { in_rich_text: false }],
    ["the middle or right button", { button: 1 }],
    ["a modifier key", { modified: true }],
    ["a new tab", { target: "_blank" }],
    ["a download", { download: true }],
    ["another site", { href: "https://other.example/pl/shipping" }],
    ["mailto", { href: "mailto:shop@example.com" }],
    ["a fragment of this page", { href: "https://shop.example/pl/terms#returns" }],
    ["an address that does not parse", { href: "http://" }],
  ])("leaves %s to the browser", (_, extra) => {
    expect(client_route(click(extra), HERE)).toBeNull();
  });

  it("takes a fragment of another page, or of this path with another query", () => {
    expect(client_route(click({ href: "https://shop.example/pl/shipping#costs" }), HERE)).toBe("/pl/shipping#costs");
    expect(client_route(click({ href: "https://shop.example/pl/terms?v=2#returns" }), HERE)).toBe("/pl/terms?v=2#returns");
  });
});
