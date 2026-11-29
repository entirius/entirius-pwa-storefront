// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, CURRENCY, OPTIONS, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// Range prices (CONFIGURABLE) show the lowest price and sell a chosen variant;
// products without a price (CUSTOM) say so and cannot be added to the cart.
// Seeded products: A hug (CONFIGURABLE, is_range, variants by light colour and size),
// A moment with a name (CUSTOM, price: null).

test("catalog tiles never show an empty price", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.unpriced));
  const tiles = page.locator('a[href^="/product/"]');
  await expect(tiles.first()).toBeVisible();
  await expect(tiles.filter({ hasText: "—" })).toHaveCount(0);
  await expect(tiles.filter({ hasText: PRODUCTS.unpriced.name })).toContainText("Price on request");
});

test("configurable product shows its lowest price and sells a chosen variant", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.alerting));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const details = page.getByRole("region", { name: "Product details" });
  await expect(details.getByText("from", { exact: true })).toBeVisible();
  await expect(details.getByText(new RegExp(`^${CURRENCY}\\s\\d+\\.\\d{2}$`)).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose an option" })).toBeDisabled();

  await details.getByRole("radio", { name: OPTIONS.size }).click();
  await details.getByRole("radio", { name: OPTIONS.in_stock_colour }).click();
  await expect(page).toHaveURL(/[?&]variant=/);
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled();
});

test("product without a price shows price on request and cannot be bought", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.unpriced));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Product details" }).getByText("Price on request")).toBeVisible();
  await expect(page.getByRole("button", { name: "Not available online" })).toBeDisabled();
});

test("search results show range prices", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByPlaceholder("Search products and categories…").fill(PRODUCTS.alerting.name);
  const row = page.locator(`a[href="${product_path(PRODUCTS.alerting)}"]`);
  await expect(row).toContainText(new RegExp(`From ${CURRENCY}\\s\\d+\\.\\d{2}`));
});
