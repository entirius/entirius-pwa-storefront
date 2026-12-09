// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it } from "vitest";
import { listing_filters, page_param, stable_key } from "./list-params";

describe("page_param", () => {
  it("reads a whole page number, 0 for anything else", () => {
    expect(page_param(undefined)).toBe(1);
    expect(page_param(["3", "4"])).toBe(3);
    expect([page_param("0"), page_param("-1"), page_param("2.5"), page_param("abc")]).toEqual([0, 0, 0, 0]);
    expect(page_param("999999999999999999999")).toBe(0);
  });
});

describe("listing_filters", () => {
  it("keeps the q_, s_ and r_ params and drops the rest", () => {
    expect(listing_filters({ q_series: ["a", "b"], s_price: "asc", r_price: "1-9", page: "2", limit: undefined, q_x: undefined }))
      .toEqual({ q_series: ["a", "b"], s_price: "asc", r_price: "1-9" });
  });
});

describe("stable_key", () => {
  it("does not depend on the order of the keys", () => {
    expect(stable_key({ a: 1, b: [2] })).toBe(stable_key({ b: [2], a: 1 }));
  });
});
