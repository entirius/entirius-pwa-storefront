// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, catalog_path } from "./support/dataset";

// Pages of a category for crawlers: page N names itself as canonical, a page past the last answers 404 (proxy.ts asks
// the products query; the page alone would stream 200), and the pagination is real links. The listing category has
// 14 tiles: one page at the default 16, two at `limit=8`.
const LISTING = catalog_path(CATEGORIES.listing);
const TILES = CATEGORIES.listing.tiles;
const LIMIT = 8;

test.beforeAll(() => {
  // The pages below rely on the dataset's count: two pages of 8, one of 16.
  expect(TILES).toBeGreaterThan(LIMIT);
  expect(TILES).toBeLessThanOrEqual(2 * LIMIT);
});

test("a page past the last one answers 404, with the default size and with a limit", async ({ request }) => {
  expect((await request.get(`${LISTING}?page=2`)).status()).toBe(404);
  expect((await request.get(`${LISTING}?limit=${LIMIT}&page=3`)).status()).toBe(404);
  expect((await request.get(`${LISTING}?page=3&limit=${LIMIT}`)).status()).toBe(404);
});

test("a page in range answers 200 and names itself as canonical", async ({ page }) => {
  const response = await page.goto(`${LISTING}?limit=${LIMIT}&page=2`);
  expect(response?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${LISTING}\\?page=2$`));
  // hreflang only on the first page.
  await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);
});

test("the pagination is real links: the next page with the other params, the first without page", async ({ page }) => {
  await page.goto(`${LISTING}?limit=${LIMIT}`);
  const next = page.locator('a[rel="next"]').first();
  await expect(next).toHaveAttribute("href", `${LISTING}?limit=${LIMIT}&page=2`);

  await next.click();
  await expect(page).toHaveURL(new RegExp(`${LISTING}\\?limit=${LIMIT}&page=2$`));
  const prev = page.locator('a[rel="prev"]').first();
  await expect(prev).toHaveAttribute("href", `${LISTING}?limit=${LIMIT}`);

  await prev.click();
  await expect(page).toHaveURL(new RegExp(`${LISTING}\\?limit=${LIMIT}$`));
});
