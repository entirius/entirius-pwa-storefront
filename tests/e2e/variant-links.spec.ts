// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { CATEGORIES, VARIANT, catalog_path, variant_path } from "./support/dataset";

// A variant opens its parent with itself chosen, wherever it is shown: its tile in a list, its line in the cart, its
// entry in the wishlist (both keep the same shape, StoredProduct with the parent). The listing category lists the
// variants of a configurable as tiles of their own.
const HREF = variant_path(VARIANT);
const tile = (page: Page) => page.locator("[data-product-tile]", { hasText: VARIANT.name });

test.beforeEach(async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
});

test("a variant's tile opens its parent with the variant chosen", async ({ page }) => {
  await expect(tile(page)).toHaveAttribute("href", HREF);
  await tile(page).click();
  await expect(page).toHaveURL(new RegExp(`${HREF.replace("?", "\\?")}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(VARIANT.parent.name);
});

test("a variant put in the cart from its tile links its line to the parent with the variant chosen", async ({ page }) => {
  await tile(page).getByRole("button", { name: `Add ${VARIANT.name} to cart` }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const lines = page.getByRole("region", { name: "Items in your cart" });
  await expect(lines.getByRole("link", { name: VARIANT.name }).first()).toHaveAttribute("href", HREF);
});

test("a variant saved from its tile opens its parent from the wishlist", async ({ page }) => {
  await tile(page).getByRole("button", { name: "Add to wishlist" }).click();
  await page.locator("header").getByRole("button", { name: "Wishlist, 1 item" }).click();
  const drawer = page.getByRole("dialog", { name: "Wishlist" });
  await expect(drawer.locator("[data-product-tile]", { hasText: VARIANT.name })).toHaveAttribute("href", HREF);
});

test("a variant chosen on its parent's page goes in the cart with a line that opens it again", async ({ page }) => {
  await page.goto(HREF);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const lines = page.getByRole("region", { name: "Items in your cart" });
  await expect(lines.getByRole("link").first()).toHaveAttribute("href", HREF);
});
