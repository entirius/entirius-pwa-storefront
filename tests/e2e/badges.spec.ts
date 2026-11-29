// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// Merchandising labels from the backend `badges` and the percentage off a special
// price. Seeded: Laundry on the line (label "Last jars", 34.99 → 24.99, -29%), Smell of earth after rain (neither).

test("product page shows the labels and the percentage off", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.reduced));
  // The product's own labels; the "Similar products" cards below carry theirs.
  const labels = page.getByRole("region", { name: "Product details" }).getByRole("list", { name: "Product labels" });
  await expect(labels.getByRole("listitem")).toHaveText(["−29%", "Last jars"]);
});

test("catalog tile carries its labels", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.reduced));
  const tile = page.locator(`a[href="${product_path(PRODUCTS.reduced)}"]`);
  await expect(tile.getByRole("list", { name: "Product labels" }).getByRole("listitem")).toHaveText([
    "−29%",
    "Last jars",
  ]);
});

test("a product without labels or a reduction shows none", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
  const tile = page.locator(`a[href="${product_path(PRODUCTS.plain)}"]`);
  await expect(tile).toBeVisible();
  await expect(tile.getByRole("list", { name: "Product labels" })).toHaveCount(0);
});
