// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, FILTER, catalog_path } from "./support/dataset";

// Catalog filters: a panel beside the listing on desktop, a sheet on phones.
// Options come from /options/ with their product counts; a choice applies on
// "Apply" and lives in the URL (q_<filter>=<value>).

const tiles = (page: import("@playwright/test").Page) =>
  page.getByRole("main").locator('a[href^="/product/"]');

test("desktop: pick a series, apply, then clear all", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
  const panel = page.getByRole("complementary", { name: "Filters" });
  await expect(panel).toBeVisible();
  await expect(tiles(page)).toHaveCount(CATEGORIES.listing.tiles);

  // A value no tile has is shown but cannot be picked.
  await expect(panel.getByRole("checkbox", { name: FILTER.absent.label })).toBeDisabled();

  await panel.getByRole("checkbox", { name: FILTER.chosen.label }).click();
  await panel.getByRole("button", { name: "Apply (1)" }).click();
  await expect(page).toHaveURL(new RegExp(`${FILTER.param}=${FILTER.chosen.value}`));
  await expect(tiles(page)).toHaveCount(FILTER.chosen.tiles);
  await expect(tiles(page).first()).toContainText(FILTER.chosen.first);
  await expect(panel.getByRole("checkbox", { name: FILTER.chosen.label })).toBeChecked();

  await panel.getByRole("button", { name: "Clear all" }).click();
  await expect(page).not.toHaveURL(new RegExp(FILTER.param));
  await expect(tiles(page)).toHaveCount(CATEGORIES.listing.tiles);
});

test("phone: filters open in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(catalog_path(CATEGORIES.listing));
  await expect(page.getByRole("complementary", { name: "Filters" })).toBeHidden();
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("checkbox", { name: FILTER.chosen.label })).toBeVisible();

  await sheet.getByRole("checkbox", { name: FILTER.chosen.label }).click();
  await sheet.getByRole("button", { name: "Apply (1)" }).click();
  await expect(page).toHaveURL(new RegExp(`${FILTER.param}=${FILTER.chosen.value}`));
  await expect(sheet).toBeHidden();
});

// The tiles' prices as numbers ("PLN 1,199.00" → 1199), in their order: a reduced tile's lower amount (the struck one is
// higher; the lowest 30-day price line is left out). A made-to-order product has none and is left out. A configurable
// shows "From PLN x", its cheapest variant: `without_ranges` leaves those out, for a price range, which keeps a
// configurable while another of its variants is inside the range.
const tile_prices = async (page: import("@playwright/test").Page, { without_ranges = false } = {}) =>
  (await tiles(page).allInnerTexts())
    .filter((text) => !(without_ranges && /From\s+PLN/.test(text)))
    .map((text) => [...text.split("Lowest price")[0].matchAll(/PLN\s*([\d,]+\.\d{2})/g)].map((m) => Number(m[1].replace(/,/g, ""))))
    .filter((amounts) => amounts.length > 0)
    .map((amounts) => Math.min(...amounts));

test("desktop: sort by price, highest first, and turn it off again", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
  const panel = page.getByRole("complementary", { name: "Filters" });
  const descending = panel.getByRole("button", { name: "Price, descending" });
  await descending.click();
  await expect(descending).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: "Apply (1)" }).click();
  await expect(page).toHaveURL(/s_price=DESC/);

  await expect(tiles(page)).toHaveCount(CATEGORIES.listing.tiles);
  const prices = await tile_prices(page);
  expect(prices.length).toBeGreaterThan(1);
  expect(prices).toEqual([...prices].sort((a, b) => b - a));

  // A second click on the active direction drops the sort.
  await descending.click();
  await expect(descending).toHaveAttribute("aria-pressed", "false");
  await expect(panel.getByRole("button", { name: "Apply (0)" })).toBeDisabled();
});

test("desktop: narrow by the price range, then reset it", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
  const panel = page.getByRole("complementary", { name: "Filters" });
  await expect(tiles(page)).toHaveCount(CATEGORIES.listing.tiles);
  const lowest = Math.min(...(await tile_prices(page)));
  // The lower handle up by ten steps (PageUp) commits a new lower bound.
  await panel.getByRole("slider").first().press("PageUp");
  await panel.getByRole("button", { name: "Apply (1)" }).click();
  await expect(page).toHaveURL(new RegExp(`r_price=${Math.floor(lowest) + 10}&r_price=`));
  await expect(tiles(page).first()).toBeVisible();
  expect(Math.min(...(await tile_prices(page, { without_ranges: true })))).toBeGreaterThanOrEqual(Math.floor(lowest) + 10);

  await panel.getByRole("button", { name: "Reset Price" }).click();
  await expect(panel.getByRole("button", { name: "Reset Price" })).toBeHidden();
});

test("phone: closing the sheet without Apply drops the choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(catalog_path(CATEGORIES.listing));
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("checkbox", { name: FILTER.chosen.label }).click();
  await expect(sheet.getByRole("button", { name: "Apply (1)" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: "Filters" }).click();
  await expect(sheet.getByRole("checkbox", { name: FILTER.chosen.label })).not.toBeChecked();
  await expect(page).not.toHaveURL(new RegExp(FILTER.param));
});
