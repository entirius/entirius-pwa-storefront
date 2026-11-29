// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, type Page } from "@playwright/test";
import { COUNTRY, GUEST_EMAIL } from "./dataset";

// The guest's address on the checkout address step. Typed in, not filled by the DEBUG "Fill test data" button, so
// the specs hold with DEBUG_MODE off. The channel delivers to Poland only.
export async function fill_address(page: Page) {
  const form = page.locator("main form");
  await form.getByLabel("Email").fill(GUEST_EMAIL);
  await form.getByLabel("First name").fill("Anna");
  await form.getByLabel("Last name").fill("Tester");
  await form.getByLabel("Street and number").fill("Testowa 1");
  await form.getByLabel("Postal code").fill(COUNTRY.postcode);
  await form.getByLabel("City").fill(COUNTRY.city);
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: COUNTRY.name }).click();
  // Choosing the country pre-fills its dialling code.
  await expect(form.getByRole("combobox", { name: "Code" })).toHaveText(COUNTRY.dialling_code);
  await form.getByLabel("Phone number").fill("600100200");
}
