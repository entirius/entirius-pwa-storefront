// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import app_config from "../../_CONFIG/app.config.json";
import channels from "../../_CONFIG/channels.config.json";
import { fill_address } from "./support/checkout";
import { CHANNEL, DISCOUNT, METHODS, PRODUCTS, product_path } from "./support/dataset";

// The cart keeps a language (the names of its methods, its messages, its order's data). A visitor who switches
// language in the middle of checkout keeps the cart as it is - code, address, chosen method - and only its stored
// language changes, by one request that carries no lines.

const CHECKOUT = `${app_config.API_BASE_URL}/api/checkout/v2/${CHANNEL}`;
const KEY = (channels as Record<string, { API_CHECKOUT_KEY: string }>)[CHANNEL].API_CHECKOUT_KEY;

test("switching language keeps the code and the chosen shipping method and changes only the cart's language", async ({
  page,
  context,
  request,
}) => {
  const items_patches: { language_code?: string; items?: unknown }[] = [];
  page.on("request", (req) => {
    if (req.method() === "PATCH" && /\/carts\/[^/]+\/items\/$/.test(req.url().split("?")[0])) {
      items_patches.push(JSON.parse(req.postData() ?? "{}"));
    }
  });

  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await summary.getByRole("textbox", { name: "Discount code" }).fill(DISCOUNT.code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByRole("list", { name: "Applied discount codes" })).toContainText(DISCOUNT.code);
  await summary.getByRole("link", { name: "Go to checkout" }).click();
  await fill_address(page);
  await page.getByRole("button", { name: "Continue to shipping" }).click();
  await page.getByRole("radio", { name: METHODS.shipping }).click();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("radiogroup").getByText(METHODS.transfer)).toBeVisible();

  const cid = (await context.cookies()).find((c) => c.name === "cid")!.value;
  const read = async (language: string) => {
    const headers = { "x-api-key": KEY };
    const cart = await (await request.get(`${CHECKOUT}/carts/${cid}/?language=${language}`, { headers })).json();
    const shipping = await (await request.get(`${CHECKOUT}/carts/${cid}/shipping-methods/?language=${language}`, { headers })).json();
    return { cart, names: (shipping as { name: string }[]).map((m) => m.name) };
  };
  const before = await read("en");
  expect(before.cart.language_code).toBe("en");
  expect(before.names).toContain(METHODS.shipping);
  const method = before.cart.shipping_method.code;
  expect(items_patches.some((body) => "language_code" in body)).toBe(false);

  // Switch to Polish on the payment step.
  await page.locator("header").getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Polish" }).click();
  await expect.poll(async () => (await read("pl")).cart.language_code).toBe("pl");

  const after = await read("pl");
  expect(after.cart.id ?? after.cart.cart_id).toBe(before.cart.id ?? before.cart.cart_id);
  expect(after.cart.shipping_method.code).toBe(method);
  expect(JSON.stringify(after.cart.discounts)).toContain(DISCOUNT.code);
  expect(after.cart.addresses.billing_address.city).toBe(before.cart.addresses.billing_address.city);
  expect(after.names).not.toContain(METHODS.shipping);
  expect(after.names.length).toBe(before.names.length);

  // Exactly one request changed the language, and it carried no lines.
  await page.waitForTimeout(1500);
  const language_patches = items_patches.filter((body) => "language_code" in body);
  expect(language_patches).toEqual([{ language_code: "pl" }]);
});
