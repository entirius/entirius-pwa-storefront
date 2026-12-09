// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it } from "vitest";
import { NORM_PRODUCTS_DATA, type RawProduct } from "@/utils/NORMALIZERS/product.normalizer";
import { product_href, stored_product } from "./stored-product";

// Rows of a list answer as matrix sends them: a variant carries its configurable's SKU and url key.
const raw = (row: Partial<RawProduct> & { sku: string }): RawProduct =>
  ({ name: row.sku, url_key: row.sku.toLowerCase(), product_type: "SIMPLE", ...row }) as RawProduct;
const [variant, variant_without_page, simple, odd] = NORM_PRODUCTS_DATA([
  raw({ sku: "SC-DOM-001-S-ROZ", url_key: "a-hug-sloik-roz", parent_sku: "SC-DOM-001", parent_url_key: "a-hug" }),
  raw({ sku: "JACKET RED", url_key: null as unknown as string, parent_sku: "JACKET", parent_url_key: "jacket" }),
  raw({ sku: "SC-CIS-002", url_key: "a-calm-breath" }),
  raw({ sku: "ODD", url_key: null as unknown as string }),
]);

describe("product_href", () => {
  it("opens a variant's parent with the variant chosen, even where the variant has a page of its own", () => {
    expect(product_href(variant)).toBe("/product/a-hug?variant=SC-DOM-001-S-ROZ");
    expect(product_href(variant_without_page)).toBe("/product/jacket?variant=JACKET%20RED");
  });

  it("opens a product on its own at its page; a key the backend left out shows in the link, unrepaired", () => {
    expect(product_href(simple)).toBe("/product/a-calm-breath");
    expect(product_href(odd)).toBe("/product/null");
  });
});

describe("stored_product", () => {
  it("keeps the target, its own page and its parent, the same shape for the cart and the wishlist", () => {
    expect(stored_product(variant)).toMatchObject({
      sku: "SC-DOM-001-S-ROZ",
      url_key: "a-hug-sloik-roz",
      parent: { sku: "SC-DOM-001", url_key: "a-hug" },
      product_type: "SIMPLE",
    });
    expect(stored_product(variant_without_page)).toMatchObject({ url_key: null, parent: { sku: "JACKET", url_key: "jacket" } });
    expect(stored_product(simple)).toMatchObject({ url_key: "a-calm-breath", parent: null, description: "" });
  });

  it("keeps the values as they came, odd ones too", () => {
    expect(stored_product(odd)).toMatchObject({ url_key: null, parent: null });
  });

  it("links the stored item as the card links the product", () => {
    for (const product of [variant, variant_without_page, simple, odd]) {
      expect(product_href(stored_product(product))).toBe(product_href(product));
    }
  });
});
