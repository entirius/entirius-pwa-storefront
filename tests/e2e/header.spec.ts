// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CATEGORIES, PRODUCTS, catalog_path, product_path } from "./support/dataset";

// Every header control has an accessible name, and the cart/wishlist names
// carry the item count — screen readers otherwise announce a bare "button".

test("every header button and link has an accessible name", async ({ page }) => {
  await page.goto(catalog_path(CATEGORIES.listing));
  const header = page.locator("header");
  const controls = header.locator("button, a");
  await expect(controls.first()).toBeVisible();

  const unnamed = await controls.evaluateAll((nodes) =>
    nodes
      .filter((n) => (n as HTMLElement).offsetParent !== null) // visible only
      .filter((n) => {
        const label = n.getAttribute("aria-label")?.trim();
        const text = (n as HTMLElement).innerText.trim();
        const img_alt = n.querySelector("img[alt]")?.getAttribute("alt")?.trim();
        return !label && !text && !img_alt;
      })
      .map((n) => n.outerHTML.slice(0, 120)),
  );
  expect(unnamed).toEqual([]);

  for (const name of ["Search", "Wishlist"]) {
    await expect(header.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(header.getByRole("link", { name: "Cart", exact: true })).toBeVisible();
});

// A control that moves at hydration takes the click meant for it to its neighbour: the press lands on one, the
// release on the other. The locale switch used to be empty in the server HTML and pushed the icons 76 px aside.
test("the header controls stay put while the page hydrates", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    (window as unknown as { __seen: Set<string> }).__seen = seen;
    const tick = () => {
      const row = document.querySelector("header");
      if (row) {
        const controls = [...row.querySelectorAll("button, a, [role=combobox]")].filter(
          (el) => (el as HTMLElement).offsetParent !== null,
        );
        if (controls.length) seen.add(controls.map((el) => Math.round(el.getBoundingClientRect().x)).join(","));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/");
  await expect(page.locator("header").getByRole("button", { name: "Search", exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  const layouts = await page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);
  expect(layouts).toHaveLength(1);
});

test("cart link name carries the item count and opens the cart page", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();

  const cart = page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ });
  await expect(cart).toBeVisible();
  await cart.click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("region", { name: "Items in your cart" })).toContainText(PRODUCTS.simple.name);
});

test("adding to the cart shows a notice with the product and the way on", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  const notice = page.getByRole("status").filter({ hasText: `${PRODUCTS.simple.name} added to cart` });
  await expect(page.locator("header").getByRole("link", { name: "Cart, 1 item" })).toBeVisible();
  await notice.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(notice).toHaveCount(0);
});
