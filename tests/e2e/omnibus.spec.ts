// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, CURRENCY, PRODUCTS, catalog_path, money, product_path } from "./support/dataset";

// EU Omnibus: every reduced price carries the lowest price of the 30 days before
// the reduction, and only reduced prices do. Seeded products: Laundry on the line (34.99 → 24.99), Smell of earth
// after rain (regular price).

const NOTE = new RegExp(`^Lowest price in the 30 days before the discount: ${CURRENCY}\\s\\d+\\.\\d{2}$`);
const NOTE_COMPACT = new RegExp(`^Lowest 30-day price: ${CURRENCY}\\s\\d+\\.\\d{2}$`);

// The product's own text: on a sold-out product the similar products (reduced tiles among them) sit inside the
// product details, under the buy area.
const OWN = ":not([data-related-products] *)";
const is_omnibus = (url: string) => /\/omnibus\/\?/.test(url);

test("reduced product shows the Omnibus price in the server HTML", async ({ request }) => {
  const html = await (await request.get(product_path(PRODUCTS.reduced))).text();
  expect(html).toMatch(new RegExp(`Lowest price in the 30 days before the discount: ${CURRENCY}\\s\\d+\\.\\d{2}`));
});

test("reduced product page shows the Omnibus price", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.reduced));
  await expect(page.getByRole("region", { name: "Product details" }).getByText(NOTE).and(page.locator(OWN))).toBeVisible();
});

test("regular price has no Omnibus line", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.plain));
  // Scoped to the product: the similar products below have reductions of their own.
  const details = page.getByRole("region", { name: "Product details" });
  await expect(details.getByText(money("34.99"))).toBeVisible();
  await expect(details.getByText(/Lowest/).and(page.locator(OWN))).toHaveCount(0);
});

test("every reduced tile in the catalog has its Omnibus line, without browser requests", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => is_omnibus(r.url()) && calls.push(r.url()));
  await page.goto(catalog_path(CATEGORIES.listing));
  const tiles = page.locator('a[href^="/product/"]');
  await expect(tiles.first()).toBeVisible();

  const reduced = tiles.filter({ has: page.locator(".line-through") });
  const count = await reduced.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(reduced.nth(i).getByText(NOTE)).toBeVisible();
  }
  await expect(tiles.filter({ hasText: /Lowest/ })).toHaveCount(count);
  // Prefetched on the server for the whole page.
  expect(calls).toEqual([]);
});

test("search results batch the Omnibus lookup into one request", async ({ page }) => {
  // A page without products: the home page's product sections already hold the
  // Omnibus prices of its sale items, which the search would then reuse.
  await page.goto("/about");
  const calls: string[] = [];
  page.on("request", (r) => is_omnibus(r.url()) && calls.push(r.url()));
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByPlaceholder("Search products and categories…").fill(PRODUCTS.reduced.name);
  const row = page.locator(`a[href="${product_path(PRODUCTS.reduced)}"]`);
  await expect(row.getByText(NOTE_COMPACT)).toBeVisible();
  expect(calls).toHaveLength(1);
});
