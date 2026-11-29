// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { PRODUCTS, SPECS, product_path } from "./support/dataset";

// Product parameters from the PIM attributes (include=full), visible ones only;
// a multi-select joins its values into one row. Seeded: A hug (a configurable: Gift options has three values).

test("product page lists the specifications and the brand", async ({ page }) => {
  await page.goto(product_path(PRODUCTS.alerting));
  await expect(page.getByText(SPECS.brand, { exact: true })).toBeVisible();

  const specs = page.getByRole("region", { name: "Specifications" });
  const row = (name: string) => specs.locator("dt", { hasText: name }).locator("+ dd");
  await expect(row(SPECS.collection_label)).toHaveText(SPECS.collection);
  await expect(row(SPECS.multi_label)).toHaveText(SPECS.multi_values);
  await expect(row(SPECS.weight_label)).toHaveText(SPECS.weight);
  await expect(specs.locator("dt", { hasText: SPECS.multi_label })).toHaveCount(1);
});
