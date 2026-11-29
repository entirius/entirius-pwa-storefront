// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { DISCOUNT, PRODUCTS, money, product_path } from "./support/dataset";

// Manual discount codes on the cart page. Seeded: CIEPLO10 (10 % off a first order, guests included) and A calm
// breath at 19.99. No order is placed, so no stock is used.

test("a code lowers the total, a wrong code is reported, a code can be removed", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const summary = page.getByRole("complementary", { name: "Order summary" });
  const total = summary.locator("div", { hasText: /^Total/ }).last();
  await expect(total).toContainText(money("19.99"));

  const code = summary.getByRole("textbox", { name: "Discount code" });
  await code.fill(DISCOUNT.unknown_code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("alert")).toHaveText("This code can’t be used with your cart.");
  await expect(total).toContainText(money("19.99"));

  await code.fill(DISCOUNT.code);
  await summary.getByRole("button", { name: "Apply" }).click();
  const applied = summary.getByRole("list", { name: "Applied discount codes" });
  await expect(applied).toContainText(DISCOUNT.code);
  await expect(total).toContainText(money("17.99"));
  await expect(summary.getByRole("alert")).toHaveCount(0);

  // The code is stored on the backend cart and survives a quantity change.
  await page.getByRole("region", { name: "Items in your cart" }).getByRole("button", { name: /increase/i }).click();
  await expect(total).toContainText(money("35.98"));
  await expect(applied).toContainText(DISCOUNT.code);

  await summary.getByRole("button", { name: `Remove code ${DISCOUNT.code}` }).click();
  await expect(applied).toHaveCount(0);
  await expect(total).toContainText(money("39.98"));
});
