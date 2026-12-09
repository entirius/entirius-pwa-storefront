// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it } from "vitest";
import { primary_category, type ProductCategory } from "./categories";

const node = (url_key: string) => ({ name: url_key, url_key });
const category = (url_key: string, depth?: number): ProductCategory => ({
  ...node(url_key),
  ...(depth ? { path: Array.from({ length: depth }, (_, i) => node(`${url_key}-${i}`)) } : {}),
});

describe("primary_category", () => {
  it("picks the deepest path", () => {
    const all = category("all", 1);
    const deep = category("jackets", 3);
    expect(primary_category([all, deep, category("outerwear", 2)])).toBe(deep);
  });

  it("keeps API order on equal depth", () => {
    const first = category("a", 2);
    expect(primary_category([first, category("b", 2)])).toBe(first);
  });

  it("falls back to the first category when none has a path", () => {
    const first = category("a");
    expect(primary_category([first, category("b")])).toBe(first);
  });

  it("returns null without categories", () => {
    expect(primary_category([])).toBeNull();
    expect(primary_category(null)).toBeNull();
    expect(primary_category(undefined)).toBeNull();
  });
});
