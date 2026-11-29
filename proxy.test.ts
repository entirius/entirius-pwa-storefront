// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import proxy from "./proxy";

vi.mock("@/utils/route-exists", () => ({ route_exists: async () => true, localized_catalog_key: async () => null }));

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
});
