// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { without_cookie_banner } from "./support/consent";
import { CATEGORIES, PICTURES, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// Product page: swipe gallery with a full-screen viewer, related in-stock products, the sticky buy bar on
// phones, no stepper for a single piece, specification values linking into the catalog.
// Seeded: A calm breath (in stock, 3 pictures, filterable attributes), Stars over the desert (sold out; in stock in
// its category: Night of falling stars and more).

const PHONE = { width: 390, height: 844 };

test.describe("gallery", () => {
  test("phone: a swipe row with a counter, no thumbnails", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(product_path(PRODUCTS.simple));
    const gallery = page.locator("[data-gallery]");
    await expect(gallery.locator("[data-gallery-counter]")).toHaveText(`1 / ${PICTURES}`);
    await expect(gallery.locator("[data-gallery-thumb]").first()).toBeHidden();

    // Retried: a scroll made before hydration is not seen by the counter.
    await expect(async () => {
      await gallery.locator("button img").first().evaluate((img) => {
        img.closest("div")!.scrollTo({ left: img.closest("div")!.clientWidth * 2 });
      });
      await expect(gallery.locator("[data-gallery-counter]")).toHaveText(`3 / ${PICTURES}`, { timeout: 500 });
    }).toPass();
  });

  test("desktop: thumbnails move the row, the first picture loads eagerly", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(product_path(PRODUCTS.simple));
    const gallery = page.locator("[data-gallery]");
    await expect(gallery.locator("[data-gallery-thumb]")).toHaveCount(PICTURES);
    await expect(gallery.locator("[data-gallery-counter]")).toBeHidden();
    await expect(gallery.locator("button img").first()).toHaveAttribute("loading", "eager");
    await expect(gallery.locator("button img").nth(1)).toHaveAttribute("loading", "lazy");

    // Retried: a click made before hydration does nothing.
    await expect(async () => {
      await gallery.locator("[data-gallery-thumb]").nth(2).click();
      await expect(gallery.locator("[data-gallery-thumb]").nth(2)).toHaveAttribute("aria-current", "true", { timeout: 500 });
    }).toPass();
  });

  test("a click opens the full-screen viewer, Escape closes it", async ({ page }) => {
    await page.goto(product_path(PRODUCTS.simple));
    await page.locator("[data-gallery] button img").first().click();
    const viewer = page.locator("[data-gallery-viewer]");
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
  });

  test("viewer keys move the viewer only and keep working on the first picture", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(product_path(PRODUCTS.simple));
    await page.locator("[data-gallery] button img").first().click();
    const viewer = page.locator("[data-gallery-viewer]");
    const counter = viewer.getByText(new RegExp(`^\\d+ / ${PICTURES}$`));
    const next = viewer.getByRole("button", { name: "Next slide" });
    await next.click();
    await expect(counter).toHaveText(`2 / ${PICTURES}`);
    // The keys reached the gallery behind too, which pulled the viewer back to its own picture.
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText(`3 / ${PICTURES}`);

    // The Previous button leaves on the first picture; the keys must still reach the viewer.
    const previous = viewer.getByRole("button", { name: "Previous slide" });
    for (const at of [`2 / ${PICTURES}`, `1 / ${PICTURES}`]) {
      await previous.click();
      await expect(counter).toHaveText(at);
    }
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(page.locator("[data-gallery] button[aria-label]").first()).toBeFocused();
  });
});

test.describe("related products", () => {
  test("an in-stock product closes the page with in-stock tiles, never itself", async ({ page }) => {
    await page.goto(product_path(PRODUCTS.simple));
    const related = page.locator("[data-related-products]");
    await expect(related.getByRole("heading", { name: "Similar products" })).toBeVisible();
    const tiles = related.locator("[data-product-tile]");
    expect(await tiles.count()).toBeGreaterThan(0);
    await expect(related.locator('[data-stock="out"]')).toHaveCount(0);
    await expect(related.locator(`a[href="${product_path(PRODUCTS.simple)}"]`)).toHaveCount(0);
    // After the product's own card, not inside it.
    await expect(page.getByRole("region", { name: "Product details" }).locator("[data-related-products]")).toHaveCount(0);
  });

  test("a sold-out product shows them right under the buy area", async ({ page }) => {
    await page.goto(product_path(PRODUCTS.sold_out));
    const card = page.getByRole("region", { name: "Product details" });
    const related = card.locator("[data-related-products]");
    await expect(related).toBeVisible();
    await expect(related.locator("[data-related-lead]")).toBeVisible();
    await expect(related.locator(`a[href="${product_path(PRODUCTS.sold_out_similar)}"]`)).toBeVisible();
    await expect(related.locator(`a[href="${product_path(PRODUCTS.sold_out)}"]`)).toHaveCount(0);
    await expect(related.locator('[data-stock="out"]')).toHaveCount(0);
  });
});

test.describe("sticky buy bar (phone)", () => {
  test.use({ viewport: PHONE });
  test.beforeEach(({ page }) => without_cookie_banner(page));

  test("slides in with the price and Add to cart once the buy area is out of view", async ({ page }) => {
    await page.goto(product_path(PRODUCTS.simple));
    const bar = page.locator("[data-buy-bar]");
    // The page is a loading spinner (footer hidden, a short document) until the product arrives: scroll after that.
    await expect(page.locator("[data-buy-area]")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(bar).toHaveAttribute("data-shown", "");
    await expect(bar.getByRole("button", { name: "Add to cart" })).toBeEnabled();
    // The buy area back in view: the bar leaves again.
    await page.locator("[data-buy-area]").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(bar).not.toHaveAttribute("data-shown", "");
  });

  test("sold out: offers the similar products instead", async ({ page }) => {
    await page.goto(product_path(PRODUCTS.sold_out));
    const bar = page.locator("[data-buy-bar]");
    // The page is a loading spinner (footer hidden, a short document) until the product arrives: scroll after that.
    await expect(page.locator("[data-buy-area]")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(bar).toHaveAttribute("data-shown", "");
    await expect(bar.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
    await expect(bar.getByRole("link", { name: "See similar" })).toHaveAttribute("href", "#related-products");
  });
});

test.describe("single piece", () => {
  const stock = (quantity: number) => async (route: import("@playwright/test").Route) => {
    const sku = new URL(route.request().url()).searchParams.get("sku");
    await route.fulfill({ json: { data: { [sku!]: { quantity, is_in_stock: true } } } });
  };

  test("no quantity stepper when exactly one piece is left", async ({ page }) => {
    await page.route(/\/stock\/\?/, stock(1));
    await page.goto(product_path(PRODUCTS.simple));
    await expect(page.getByRole("button", { name: "Add to cart" }).first()).toBeEnabled();
    await expect(page.getByRole("button", { name: "Increase quantity" })).toHaveCount(0);
  });

  test("the stepper stays for several pieces", async ({ page }) => {
    await page.route(/\/stock\/\?/, stock(5));
    await page.goto(product_path(PRODUCTS.simple));
    await expect(page.getByRole("button", { name: "Increase quantity" })).toBeEnabled();
  });
});

test("specification values that are catalog filters link to the filtered listing", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.simple));
  const specs = page.getByRole("region", { name: "Specifications" });
  // The link names the product's category by its key (idx) or its url key, whichever the storefront writes.
  const listing = /^\/catalog\/(kolekcja-cisza|silence-collection)/;
  await expect(specs.getByRole("link", { name: "Silence", exact: true })).toHaveAttribute("href", new RegExp(`${listing.source}\\?q_series=cisza$`));
  await expect(specs.getByRole("link", { name: "Morning", exact: true })).toHaveAttribute("href", new RegExp(`${listing.source}\\?q_pora-dnia=poranek$`));
  // A value that is no filter stays plain text.
  await expect(specs.getByRole("link", { name: "17 °C" })).toHaveCount(0);
});

test("catalog: pagination above and below the list, no single-piece label by default", async ({ page }) => {
  await page.goto(`${catalog_path(CATEGORIES.listing)}?limit=4`);
  const list = page.locator("[data-catalog-list]");
  await expect(list.locator("[data-product-tile]").first()).toBeVisible();
  await expect(list.getByRole("navigation", { name: "pagination" })).toHaveCount(2);
  await expect(page.locator("[data-single-piece]")).toHaveCount(0);

  await list.getByRole("navigation", { name: "pagination" }).last().getByRole("link", { name: /next/i }).click();
  await expect(page).toHaveURL(/page=2/);
});
