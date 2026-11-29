// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import app_config from "../../_CONFIG/app.config.json";
import { CATEGORIES, OTHER_LANGUAGE, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// The interface language is the `lg` cookie (the proxy keeps an existing one). The
// default country lists en next to pl, so a visitor who chose Polish gets Polish text and
// prices formatted the Polish way, and the product and category names of the language.

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "lg", value: OTHER_LANGUAGE.code, url: app_config.SITE_URL }]);
});

test("product page in Polish", async ({ page }) => {
  await page.goto(product_path({ url_key: PRODUCTS.simple.pl_url_key }));
  await expect(page.locator("html")).toHaveAttribute("lang", OTHER_LANGUAGE.code);
  const details = page.getByRole("region", { name: "Szczegóły produktu" });
  await expect(details.getByText("z VAT")).toBeVisible();
  // Intl puts a no-break space before the currency symbol.
  await expect(details.getByText(/^\d+,\d{2}\szł$/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Dodaj do koszyka" })).toBeEnabled();
});

test("catalog and empty cart in Polish", async ({ page }) => {
  await page.goto(catalog_path({ url_key: CATEGORIES.listing.pl_url_key }));
  const filters = page.getByRole("complementary", { name: "Filtry" });
  await expect(filters.getByRole("heading", { name: "Sortowanie" })).toBeVisible();

  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Twój koszyk" })).toBeVisible();
  await expect(page.getByText("Twój koszyk jest pusty")).toBeVisible();
});

// Category url keys belong to a language (`breath` / `oddech`): an address with another language's key goes to
// the active one's, and the menu's configured keys are turned into it too.
test("a category address and the menu follow the language's url keys", async ({ page }) => {
  const response = await page.goto(catalog_path(CATEGORIES.listing));
  expect(response?.request().redirectedFrom()?.url()).toMatch(new RegExp(`/catalog/${CATEGORIES.listing.url_key}$`));
  await expect(page).toHaveURL(new RegExp(`/catalog/${CATEGORIES.listing.pl_url_key}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(CATEGORIES.listing.pl_name);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("listitem").first()).toHaveText(CATEGORIES.menu_root.pl_name);
});

test("a crawler without cookies reads a category in the profile's language", async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } }); // no `lg` cookie
  const page = await context.newPage();
  await page.goto(catalog_path(CATEGORIES.listing));
  await expect(page).toHaveURL(new RegExp(`/catalog/${CATEGORIES.listing.pl_url_key}$`));
  await expect(page.locator("html")).toHaveAttribute("lang", OTHER_LANGUAGE.code);
  await context.close();
});
