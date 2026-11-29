// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { DISCOUNT, GRATIS, money } from "./support/dataset";

// Gifts on the cart page. Seeded: the gift rule SLOIK_PREZENT_150 (one piece from 150.00, PLN) with accessories as its
// gift pool; two shelves for three jars (2 x 79.99) reach it, one does not; CIEPLO10 does not combine with it.
// No order is placed. Written against the rule's data and not yet run: the stack's carts offer no gift (GRATIS.reason).

test.fixme(true, GRATIS.reason);

async function shelves_in_cart(page: Page) {
  await page.goto(`/product/${GRATIS.product.url_key}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const items = page.getByRole("region", { name: "Items in your cart" });
  const gift = page.getByRole("region", { name: "Gift" });
  const total = page.getByRole("complementary", { name: "Order summary" }).locator("div", { hasText: /^Total/ }).last();
  await expect(total).toContainText(money("79.99"));
  return { items, gift, total };
}

test("a gift is picked over the threshold and removed when the cart falls under it", async ({ page }) => {
  const { items, gift, total } = await shelves_in_cart(page);
  const shelf_line = items.getByRole("listitem").filter({ hasText: GRATIS.product.name });

  // Under the threshold: the card says how much is missing.
  await expect(gift).toContainText(`Add ${money("70.01")} more to get a gift.`);
  await shelf_line.getByRole("button", { name: /increase/i }).click();
  await expect(total).toContainText(money("159.98"));
  await expect(gift).toContainText("Choose your gift.");
  await gift.getByRole("radio", { name: new RegExp(GRATIS.gift.name) }).click();

  const gift_line = items.getByRole("listitem").filter({ hasText: GRATIS.gift.name });
  await expect(gift_line).toContainText("Gift");
  await expect(gift.getByRole("radio", { name: new RegExp(GRATIS.gift.name) })).toBeChecked();

  // Back under the threshold: the backend drops the gift and the card says so.
  await shelf_line.getByRole("button", { name: /decrease/i }).click();
  await expect(total).toContainText(money("79.99"));
  await expect(gift_line).toHaveCount(0);
  await expect(gift).toContainText("Your gift was removed because the cart total changed. Choose it again.");
});

test("a discount code that does not combine with the gift replaces it", async ({ page }) => {
  const { items, gift } = await shelves_in_cart(page);
  await items.getByRole("button", { name: /increase/i }).click();
  await gift.getByRole("radio", { name: new RegExp(GRATIS.gift.name) }).click();
  const summary = page.getByRole("complementary", { name: "Order summary" });

  await summary.getByRole("textbox", { name: "Discount code" }).fill(DISCOUNT.unknown_code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("alert")).toHaveText("This code can’t be used with your cart.");
  // The refused code is the code form's business, not an item problem.
  await expect(items.getByRole("alert")).toHaveCount(0);
  await expect(items.getByRole("listitem").filter({ hasText: GRATIS.gift.name })).toContainText("Gift");

  await summary.getByRole("textbox", { name: "Discount code" }).fill(DISCOUNT.code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("alert")).toHaveText("Your gift was removed: it can’t be combined with this code.");
  await expect(items.getByRole("listitem").filter({ hasText: GRATIS.gift.name })).toHaveCount(0);
});
