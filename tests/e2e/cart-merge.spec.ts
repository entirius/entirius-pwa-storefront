// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { login, save_customer_cart, test_account } from "./support/account";
import { CURRENCY, PRODUCTS } from "./support/dataset";

// Signing in joins the guest's cart with the cart the customer saved earlier (a
// SKU in both gets the sum); signing out takes the cart off the device and the
// next sign-in brings it back. No order is placed, so no stock is used. On the spec's own customer, whose open carts
// are closed first (support/account.ts).

const cart_link = (page: Page) => page.locator("header").getByRole("link", { name: /^Cart/ });

async function add_to_cart(page: Page, url_key: string) {
  await page.goto(`/product/${url_key}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status").filter({ hasText: "added to cart" })).toBeVisible();
}

test("the guest cart joins the saved cart on login and comes back after logout", async ({ page, request }) => {
  // Two logins, each waiting for the cart merge, and several backend cart recalculations.
  test.slow();
  const email = await test_account(request, "cart-merge");
  await save_customer_cart(request, email, [{ sku: PRODUCTS.other.sku, quantity: 2 }]);

  await add_to_cart(page, PRODUCTS.simple.url_key);
  await add_to_cart(page, PRODUCTS.other.url_key);
  // The cart page syncs the guest cart to the backend (the `cid` the merge closes);
  // the total carries an amount once the backend answered.
  await page.goto("/cart");
  await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText(new RegExp(`Total.*${CURRENCY}`));
  await expect(cart_link(page)).toHaveAccessibleName("Cart, 2 items");

  await login(page, email);
  await expect(cart_link(page)).toHaveAccessibleName("Cart, 4 items");
  await page.goto("/cart");
  const lines = page.getByRole("region", { name: "Items in your cart" });
  await expect(lines).toContainText(PRODUCTS.simple.name);
  await expect(lines).toContainText(PRODUCTS.other.name);
  // Wait for the merged cart to reach the customer's backend cart.
  await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText(new RegExp(`Total.*${CURRENCY}`));

  await page.goto("/profile");
  await page.getByRole("button", { name: "Log out" }).click();
  // Logout sends the app home itself; let that navigation finish before the next login.
  await expect(page).toHaveURL(/\/$/);
  await expect(cart_link(page)).toHaveAccessibleName("Cart");

  await login(page, email);
  await expect(cart_link(page)).toHaveAccessibleName("Cart, 4 items", { timeout: 15_000 });
});
