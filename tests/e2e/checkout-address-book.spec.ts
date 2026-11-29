// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { login, save_address, set_default_address, test_account, type BookAddress } from "./support/account";
import { COMPANY, COUNTRY, PRODUCTS, product_path } from "./support/dataset";

// Checkout address step. Signed in, a cart without an address starts from the default address-book entry and
// the profile's email; one line above each block opens the book in a sheet, picking an entry fills the block
// (a company entry with its invoice data). Postal code and phone follow the country (guest form). No order
// is placed.

const HOME: BookAddress = {
  firstname: "Anna",
  lastname: "Tester",
  street: "Testowa 1",
  city: COUNTRY.city,
  postcode: COUNTRY.postcode,
  country_code: COUNTRY.code,
  dialling_code: COUNTRY.dialling_code,
  telephone: "600100200",
  is_company: false,
  company: null,
  tax_id: null,
};
const OFFICE: BookAddress = {
  ...HOME,
  street: COMPANY.street,
  city: COMPANY.city,
  postcode: COMPANY.postcode,
  telephone: COMPANY.telephone,
  is_company: true,
  company: COMPANY.name,
  tax_id: COMPANY.tax_id,
};

async function to_checkout(page: Page) {
  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ })).toBeVisible();
  await page.goto("/checkout");
  await expect(page.getByRole("button", { name: "Continue to shipping" })).toBeEnabled();
}

test("signed in: the default address fills the step and the book sheet swaps it", async ({ page, request }) => {
  const email = await test_account(request, "address-book", { addresses: true });
  await save_address(request, email, HOME);
  await set_default_address(request, email, await save_address(request, email, OFFICE));
  await login(page, email);
  await to_checkout(page);

  const billing = page.getByRole("group", { name: "Billing details" });
  await expect(billing.getByLabel("Email")).toHaveValue(email);
  await expect(billing.getByLabel("Street and number")).toHaveValue(OFFICE.street);
  await expect(billing.getByLabel("Postal code")).toHaveValue(OFFICE.postcode);
  await expect(page.getByLabel("Request a VAT invoice")).toBeChecked();
  await expect(page.getByLabel("Company")).toHaveValue(OFFICE.company!);

  // One line in the form; the entries live in the sheet.
  const book = billing.getByRole("button", { name: new RegExp(`${OFFICE.street}, ${OFFICE.postcode} ${OFFICE.city}.*Change`) });
  await expect(book).toBeVisible();
  await expect(page.getByRole("radiogroup")).toHaveCount(0);

  await book.click();
  const sheet = page.getByRole("dialog", { name: "Saved addresses" });
  await expect(sheet.getByRole("radio", { name: new RegExp(OFFICE.street) })).toBeChecked();
  await sheet.getByRole("radio", { name: new RegExp(HOME.street) }).click();
  await expect(sheet).toBeHidden();

  await expect(billing.getByLabel("Street and number")).toHaveValue(HOME.street);
  await expect(billing.getByLabel("Postal code")).toHaveValue(HOME.postcode);
  await expect(page.getByLabel("Request a VAT invoice")).not.toBeChecked();
  // The whole block changed at once: no rule saw the old country. (With a Poland-only channel both entries are Polish,
  // so this country assertion is trivially true.)
  await expect(billing.locator('[data-slot="form-message"]')).toHaveCount(0);

  // An edited block is no longer the book entry.
  await billing.getByLabel("Street and number").fill("Testowa 2");
  await expect(billing.getByRole("button", { name: "Choose a saved address" })).toBeVisible();

  await page.getByRole("button", { name: "Continue to shipping" }).click();
  await expect(page.getByRole("button", { name: "Continue to payment" })).toBeVisible();
});

test("postal code and phone follow the country", async ({ page }) => {
  await to_checkout(page);
  const billing = page.getByRole("group", { name: "Billing details" });
  // A guest has no address book.
  await expect(billing.getByRole("button", { name: "Choose a saved address" })).toHaveCount(0);

  // The step validates a field when it is left (mode onBlur): Tab out of each one.
  const type = async (label: string, value: string) => {
    await billing.getByLabel(label).fill(value);
    await billing.getByLabel(label).press("Tab");
  };

  await billing.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: COUNTRY.name }).click();
  await expect(billing.getByText(`For example ${COUNTRY.postcode}`)).toBeVisible();
  await type("Postal code", "00001");
  await type("Phone number", "6001");
  await expect(billing.getByText("Enter a postal code in this country’s format")).toBeVisible();
  await expect(billing.getByText("Enter a valid phone number")).toBeVisible();
  await type("Postal code", COUNTRY.postcode);
  await type("Phone number", "600100200");
  await expect(billing.getByText("Enter a postal code in this country’s format")).toBeHidden();
  await expect(billing.getByText("Enter a valid phone number")).toBeHidden();
});

// The demo channel delivers to Poland only, so no second country's format can be chosen.
test.skip("postal code and phone follow the country: Germany", async ({ page }) => {
  await to_checkout(page);
  const billing = page.getByRole("group", { name: "Billing details" });
  const type = async (label: string, value: string) => {
    await billing.getByLabel(label).fill(value);
    await billing.getByLabel(label).press("Tab");
  };
  // Germany: five digits, and a Berlin number with +49.
  await billing.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Germany" }).click();
  await expect(billing.getByText("For example 10115")).toBeVisible();
  await expect(billing.getByRole("combobox", { name: "Code" })).toHaveText("+49");
  await type("Postal code", "10115");
  await type("Phone number", "30901820");
  await expect(billing.getByText("Enter a postal code in this country’s format")).toBeHidden();
  await expect(billing.getByText("Enter a valid phone number")).toBeHidden();
});
