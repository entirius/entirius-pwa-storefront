// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { MATRIX, PRODUCTS } from "./support/dataset";

// The cart never asks for more than the real-time stock: a quantity stored in an earlier session
// (when the stock was higher) is lowered on the cart page, and the stepper stops at the stock.
// No order is placed, so no stock is used.

const PRODUCT = PRODUCTS.other;
const SKU = PRODUCT.sku;

test("the cart page lowers a stored quantity to the stock and stops the stepper there", async ({ page, request }) => {
  const response = await request.get(`${MATRIX}/stock/`, {
    params: { sku: SKU },
  });
  const stock: number = (await response.json())[SKU].quantity;
  expect(stock).toBeGreaterThan(0);

  await page.addInitScript(
    ([sku, name, url_key, quantity]) => {
      const item = { sku, name, url_key, price: null, media: [], quantity };
      if (!localStorage.getItem("CART")) localStorage.setItem("CART", JSON.stringify({ [sku as string]: item }));
    },
    [SKU, PRODUCT.name, PRODUCT.url_key, stock + 5] as const,
  );
  await page.goto("/cart");

  const lines = page.getByRole("region", { name: "Items in your cart" });
  await expect(lines.getByText(String(stock), { exact: true })).toBeVisible();
  await expect(lines.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
});

// A line the stock reports sold out stays in the cart (the backend flags it) but cannot grow; it can still shrink.
test("the stepper of a sold-out line does not grow", async ({ page }) => {
  await page.route(/\/stock\/\?/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ [SKU]: { quantity: 0, is_in_stock: false } }),
    }),
  );
  await page.addInitScript(([sku, name, url_key]) => {
    const item = { sku, name, url_key, price: null, media: [], quantity: 2 };
    if (!localStorage.getItem("CART")) localStorage.setItem("CART", JSON.stringify({ [sku]: item }));
  }, [SKU, PRODUCT.name, PRODUCT.url_key]);
  await page.goto("/cart");

  const lines = page.getByRole("region", { name: "Items in your cart" });
  await expect(lines.getByText("2", { exact: true })).toBeVisible();
  await expect(lines.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
  await lines.getByRole("button", { name: "Decrease quantity" }).click();
  await expect(lines.getByText("1", { exact: true })).toBeVisible();
});
