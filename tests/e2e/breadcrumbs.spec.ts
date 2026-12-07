// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { CATEGORIES, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// Category and product pages carry an H1 and a breadcrumb trail built from the
// API (`breadcrumbs` on the category, the deepest category's `path` on the product), plus
// a matching BreadcrumbList in JSON-LD.

const LISTING = CATEGORIES.listing;

async function breadcrumb_ld(page: Page) {
  const blocks = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  return blocks
    .flatMap((b) => [JSON.parse(b)].flat())
    .find((d: { "@type"?: string }) => d["@type"] === "BreadcrumbList");
}

test("category page has a heading, description and breadcrumbs", async ({ page }) => {
  await page.goto(catalog_path(LISTING));
  await expect(page.getByRole("heading", { level: 1, name: LISTING.name })).toBeVisible();
  await expect(page.getByText(LISTING.description)).toBeVisible();

  const nav = page.getByRole("navigation", { name: "breadcrumb" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  await expect(nav.locator('[aria-current="page"]')).toHaveText(LISTING.name);

  const ld = await breadcrumb_ld(page);
  expect(ld.itemListElement.map((i: { name: string }) => i.name)).toEqual([...LISTING.trail, LISTING.name]);
});

test("product page breadcrumbs lead back to its category", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.simple));
  const nav = page.getByRole("navigation", { name: "breadcrumb" });
  await expect(nav.locator('[aria-current="page"]')).toHaveText(PRODUCTS.simple.name);

  const ld = await breadcrumb_ld(page);
  expect(ld.itemListElement.map((i: { name: string }) => i.name)).toEqual([
    ...LISTING.trail,
    LISTING.name,
    PRODUCTS.simple.name,
  ]);

  await nav.getByRole("link", { name: LISTING.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/catalog/${LISTING.url_key}$`));
  await expect(page.getByRole("heading", { level: 1, name: LISTING.name })).toBeVisible();
});
