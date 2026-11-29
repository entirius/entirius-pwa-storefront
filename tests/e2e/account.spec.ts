// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { login, test_account } from "./support/account";
import { CHECKOUT_METHODS, COUNTRY, PRODUCTS, product_path } from "./support/dataset";

// Logged-in customer: login, profile, address book, token refresh, logout, an order. On the spec's own fixed
// account (support/account.ts), reset first: no open cart, no saved address, the account's own names.

test.describe.configure({ mode: "serial" });

let email: string;

test.beforeAll(async ({ request }) => {
  email = await test_account(request, "account", { addresses: true, names: true });
});

test("login opens the profile, logout returns to the sign-in sheet and ends the session", async ({
  page,
  context,
}) => {
  await login(page, email);
  await expect(page.getByText(email)).toBeVisible();
  const refresh_token = (await context.cookies()).find((cookie) => cookie.name === "rt");
  expect(refresh_token, "refresh token cookie").toBeTruthy();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.locator("header").getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByText(email)).toHaveCount(0);
  // A refresh sent with the old cookie, as one that raced the logout does, is refused: the logout revoked the token.
  await context.addCookies([refresh_token!]);
  const late = await page.request.post("/session/refresh");
  expect(late.status()).toBe(401);
  expect(await late.json()).toEqual({ error: "refused" });
});

test("profile edit: names are saved and survive a reload", async ({ page }) => {
  await login(page, email);
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("First name").fill("Edith");
  await page.getByLabel("Last name").fill("Profile");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Edith Profile")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Edith Profile")).toBeVisible();
});

test("address book: add, edit, set default, delete", async ({ page }) => {
  await login(page, email);
  await page.getByRole("link", { name: "Delivery addresses" }).click();
  await expect(page.getByRole("heading", { name: "Delivery addresses" })).toBeVisible();
  await expect(page.getByText("You have no saved addresses yet.")).toBeVisible();

  const add = async (first: string, street: string) => {
    await page.getByRole("button", { name: "Add address" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("First name").fill(first);
    await sheet.getByLabel("Last name").fill("Tester");
    await sheet.getByLabel("Street and number").fill(street);
    await sheet.getByLabel("Postal code").fill(COUNTRY.postcode);
    await sheet.getByLabel("City").fill("Warsaw");
    await sheet.getByLabel("Phone number").fill("500600700");
    await sheet.getByRole("button", { name: "Save address" }).click();
    await expect(sheet).toBeHidden();
  };

  const cards = page.getByRole("list", { name: "Saved addresses" }).getByRole("listitem");
  const card = (name: string) => cards.filter({ hasText: name });

  await add("Anna", "Main Street 1");
  await expect(card("Anna Tester")).toContainText("Main Street 1");
  await add("Bruno", "Side Street 2");
  await expect(cards).toHaveCount(2);

  // Edit
  await card("Anna Tester").getByRole("button", { name: "Edit address" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("Street and number")).toHaveValue("Main Street 1");
  await sheet.getByLabel("Street and number").fill("Main Street 10");
  await sheet.getByRole("button", { name: "Save address" }).click();
  await expect(sheet).toBeHidden();
  await expect(card("Anna Tester")).toContainText("Main Street 10");

  // Set default — exactly one card carries the badge, and it survives a reload.
  await card("Bruno Tester").getByRole("button", { name: "Set default" }).click();
  await expect(card("Bruno Tester")).toContainText("Default");
  await page.reload();
  await expect(card("Bruno Tester")).toContainText("Default");
  await expect(card("Anna Tester")).not.toContainText("Default");

  // Delete (window.confirm)
  page.once("dialog", (d) => d.accept());
  await card("Anna Tester").getByRole("button", { name: "Delete address" }).click();
  await expect(cards).toHaveCount(1);
  await page.reload();
  await expect(cards).toHaveCount(1);
  await expect(card("Bruno Tester")).toBeVisible();
});

test("the refresh token is out of reach of scripts", async ({ page, context }) => {
  await login(page, email);
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "rt")?.httpOnly, "rt is HttpOnly").toBe(true);
  expect(cookies.find((c) => c.name === "at")?.httpOnly, "at stays readable for the API layer").toBe(false);
  const readable = await page.evaluate(() => document.cookie.split("; ").map((c) => c.split("=")[0]));
  expect(readable).toContain("at");
  expect(readable).not.toContain("rt");
});

test("an invalid access token is refreshed transparently", async ({ page, context }) => {
  await login(page, email);
  const at = (await context.cookies()).find((c) => c.name === "at");
  expect(at, "access token cookie").toBeTruthy();
  // Stand in for an expired token (access lives 5 min): the API answers 401, the engine asks the storefront's
  // /session/refresh, which refreshes with the HttpOnly `rt`, and retries.
  await context.addCookies([{ ...at!, value: "expired.access.token" }]);

  const refreshed = page.waitForResponse((r) => r.url().endsWith("/session/refresh"));
  await page.reload();
  expect((await refreshed).ok()).toBe(true);
  await expect(page.getByText(email)).toBeVisible();
  const next = (await context.cookies()).find((c) => c.name === "at");
  expect(next?.value).not.toBe("expired.access.token");
});

test("cart requests carry the customer token after login", async ({ page }) => {
  await login(page, email);
  await page.goto(product_path(PRODUCTS.other));
  await page.getByRole("button", { name: "Add to cart" }).click();
  // The cart page syncs the backend cart.
  const cart_call = page.waitForResponse(
    (r) => r.url().includes("/api/checkout/v2/") && r.url().includes("/carts/"),
  );
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  const res = await cart_call;
  expect(res.ok()).toBe(true);
  expect(res.request().headers()["authorization"]).toMatch(/^Bearer \S+$/);

  // The cart now belongs to the account and would come back at the next login:
  // empty it, so the order test below starts from an empty cart.
  const closed = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().includes("/carts/"));
  await page.getByRole("region", { name: "Items in your cart" }).getByRole("button", { name: /^Remove/ }).click();
  expect((await closed).ok()).toBe(true);
});

test("an order placed while logged in shows in my orders and its detail", async ({ page }) => {
  await login(page, email);
  await page.goto(product_path(PRODUCTS.simple));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.locator("header").getByRole("link", { name: /^Cart, 1 item$/ }).click();
  await page.getByRole("complementary", { name: "Order summary" }).getByRole("link", { name: "Go to checkout" }).click();
  await expect(page).toHaveURL(/\/checkout$/);

  const form = page.locator("main form");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("First name").fill("Olga");
  await form.getByLabel("Last name").fill("Orders");
  await form.getByLabel("Street and number").fill("Zamowien 3");
  await form.getByLabel("Postal code").fill(COUNTRY.postcode);
  await form.getByLabel("City").fill("Warsaw");
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: COUNTRY.name }).click();
  await form.getByLabel("Phone number").fill("600100200");
  const to_shipping = page.getByRole("button", { name: "Continue to shipping" });
  await expect(to_shipping).toBeEnabled();
  await to_shipping.click();
  await page.getByRole("radiogroup").getByRole("radio").first().click();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.getByRole("radiogroup").getByText(CHECKOUT_METHODS.transfer).click();
  await page.getByRole("button", { name: "Continue to review" }).click();

  const placed = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/orders\/?(\?|$)/.test(r.url()),
  );
  await expect(page.locator("[data-agreement-required]")).toHaveCount(2);
  for (const required of await page.locator("[data-agreement-required]").all()) {
    await required.getByRole("checkbox").click();
  }
  await page.getByRole("button", { name: "Order with obligation to pay" }).click();
  const response = await placed;
  expect(response.status()).toBe(201);
  const ref: string = (await response.json()).order_pretty_id;
  await expect(page).toHaveURL(`/checkout/success?ref=${ref}`);

  // My orders → the order card → its detail; both read checkout v2.
  await page.goto("/profile/orders");
  await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
  const card = page.getByRole("link", { name: new RegExp(`#${ref}`) });
  await expect(card).toContainText("1 item");

  await card.click();
  await expect(page).toHaveURL(`/profile/orders/${ref}`);
  await expect(page.getByRole("heading", { name: `Order #${ref}` })).toBeVisible();
  await expect(page.getByText(PRODUCTS.simple.name)).toBeVisible();
  await expect(page.getByText("Olga Orders").first()).toBeVisible();

  // Same time on the card and the detail (v1 used to send a zone-less UTC time,
  // which the list showed hours off).
  const placed_at = (await page.getByText(/^Placed /).innerText()).replace(/^Placed /, "");
  await page.goBack();
  await expect(card).toContainText(placed_at);
});
