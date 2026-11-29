// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { DISCOUNT, GRATIS, money } from "./support/dataset";

// Gifts on the cart page. Seeded: the gift rule SLOIK_PREZENT_150 (code PREZENT150: one piece from 150.00 after the
// discounts, PLN, automatic) with eight accessories as its gift pool, a picked gift costing 1.00; two shelves for three
// jars (2 x 79.99) reach it, one does not. CIEPLO10 combines with the rule, but its 10 % takes two shelves under
// 150.00, so the gift goes. No order is placed.

async function shelves_in_cart(page: Page) {
  await page.goto(`/product/${GRATIS.product.url_key}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const items = page.getByRole("region", { name: "Items in your cart" });
  const gift = page.getByRole("region", { name: "Gift" });
  const total = page.getByRole("complementary", { name: "Order summary" }).locator("div", { hasText: /^Total/ }).last();
  await expect(total).toContainText(money("79.99"));
  return { items, gift, total, shelf_line: items.getByRole("listitem").filter({ hasText: GRATIS.product.name }) };
}

const radio = (gift: ReturnType<Page["getByRole"]>, name: string) => gift.getByRole("radio", { name: new RegExp(name) });

test("a gift is picked over the threshold, follows the tier and can be removed", async ({ page }) => {
  const { items, gift, total, shelf_line } = await shelves_in_cart(page);

  // Under the threshold the card says how much is missing.
  await expect(gift).toContainText(`Add ${money("70.01")} more to get a gift.`);
  await shelf_line.getByRole("button", { name: /increase/i }).click();
  await expect(total).toContainText(money("159.98"));
  await expect(gift).toContainText("Choose your gift.");
  await radio(gift, GRATIS.gift.name).click();

  const gift_line = items.getByRole("listitem").filter({ hasText: GRATIS.gift.name });
  await expect(gift_line).toContainText("Gift");
  await expect(gift_line).toContainText(money(GRATIS.gift.price));
  await expect(total).toContainText(money("160.98"));
  await expect(radio(gift, GRATIS.gift.name)).toBeChecked();

  // Back under the threshold: the backend drops the gift and the card says so.
  await shelf_line.getByRole("button", { name: /decrease/i }).click();
  await expect(total).toContainText(money("79.99"));
  await expect(gift_line).toHaveCount(0);
  await expect(gift).toContainText("Your gift was removed because the cart total changed. Choose it again.");

  // Over it again: another gift of the pool, then removed with the line's button.
  await shelf_line.getByRole("button", { name: /increase/i }).click();
  await radio(gift, GRATIS.other_gift.name).click();
  const other_line = items.getByRole("listitem").filter({ hasText: GRATIS.other_gift.name });
  await expect(other_line).toContainText(money(GRATIS.other_gift.price));
  await expect(total).toContainText(money("160.98"));
  await other_line.getByRole("button", { name: `Remove ${GRATIS.other_gift.name}` }).click();
  await expect(other_line).toHaveCount(0);
  await expect(total).toContainText(money("159.98"));
});

test("a discount code keeps the gift, one that does not combine replaces it", async ({ page }) => {
  const { items, gift, total, shelf_line } = await shelves_in_cart(page);
  await shelf_line.getByRole("button", { name: /increase/i }).click();
  await radio(gift, GRATIS.gift.name).click();
  await expect(total).toContainText(money("160.98"));

  const summary = page.getByRole("complementary", { name: "Order summary" });
  await summary.getByRole("textbox", { name: "Discount code" }).fill(DISCOUNT.unknown_code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("alert")).toHaveText("This code can’t be used with your cart.");
  // The refused code is the code form's business, not an item problem.
  await expect(items.getByRole("alert")).toHaveCount(0);
  await expect(items.getByRole("listitem").filter({ hasText: GRATIS.gift.name })).toContainText("Gift");
  await expect(total).toContainText(money("160.98"));

  await summary.getByRole("textbox", { name: "Discount code" }).fill(DISCOUNT.code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("alert")).toHaveText("Your gift was removed: it can’t be combined with this code.");
  await expect(items.getByRole("listitem").filter({ hasText: GRATIS.gift.name })).toHaveCount(0);
});
