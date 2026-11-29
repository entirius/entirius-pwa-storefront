// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CHANNEL_KEYS, CHECKOUT, LANGUAGE, PRODUCTS, product_path } from "./support/dataset";

// The country list of the checkout address comes from the checkout channel, not from a fixed list.
// No order is placed.

test("the address form offers the countries of the checkout channel", async ({ page, request }) => {
  const response = await request.get(`${CHECKOUT}/countries/`, {
    params: { language: LANGUAGE },
    headers: { "x-api-key": CHANNEL_KEYS.API_CHECKOUT_KEY },
  });
  const expected: string[] = (await response.json()).countries.map((c: { label: string }) => c.label).sort();

  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.goto("/checkout");
  await page.locator("main form").getByRole("combobox", { name: "Country" }).click();
  await expect(page.getByRole("option")).toHaveText(expected);
});
