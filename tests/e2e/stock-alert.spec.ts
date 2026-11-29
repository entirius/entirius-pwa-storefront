// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page, type Route } from "@playwright/test";
import app_config from "../../_CONFIG/app.config.json";
import { login, test_account } from "./support/account";
import { CHANNEL, CHANNEL_KEYS, LANGUAGE, PRODUCTS, VARIANTS, product_path } from "./support/dataset";

// "Tell me when it is back" needs the channel's stock-alerts key (cookie `sa_key`, from API_STOCK_ALERTS_KEY). The
// UI tests set the cookie and answer the stock-alerts API and the stock themselves; the last test posts for real
// and skips unless the channel has a key.
// Seeded: A hug is configurable by light colour and size; its Jar in rose (SC-DOM-001-S-ROZ) is sold out, the Jar in
// amber is in stock; Stars over the desert (no variants) is sold out.

const CONFIGURABLE = product_path(PRODUCTS.alerting);
const SOLD_OUT_SIZE = VARIANTS.sold_out;
const SOLD_OUT = product_path(PRODUCTS.sold_out);
const SUBSCRIBE = /\/stock-alerts\/v2\/[^/]+\/subscriptions\/$/;
const STOCK = /\/stock\/\?/;
const EMAIL = "ann@example.com";
// How the form names the sold-out variant: its options as the product page lists them.
const SOLD_OUT_LABEL = "Light colour rose, Size Jar";
const has_stock_alerts_key = !!CHANNEL_KEYS.API_STOCK_ALERTS_KEY;

async function with_key(page: Page) {
  const host = new URL(app_config.SITE_URL).hostname;
  await page.context().addCookies([{ name: "sa_key", value: "test-key", domain: host, path: "/" }]);
}

// Every asked SKU is in stock except the `sold_out` ones (left out of the answer, as the backend does); "all": none is.
async function stock(page: Page, sold_out: () => string[] | "all") {
  await page.route(STOCK, (route) => {
    const skus = new URL(route.request().url()).searchParams.getAll("sku");
    const out = sold_out();
    const body = Object.fromEntries(
      skus.filter((sku) => out !== "all" && !out.includes(sku)).map((sku) => [sku, { quantity: 5, is_in_stock: true }]),
    );
    return route.fulfill({ json: body });
  });
}

// Records the posts and answers each with `status`.
async function subscriptions(page: Page, status: () => number) {
  const posts: Record<string, unknown>[] = [];
  await page.route(SUBSCRIBE, (route: Route) => {
    posts.push(route.request().postDataJSON());
    const code = status();
    return route.fulfill({ status: code, json: code === 201 ? { status: "saved" } : { error: "X" } });
  });
  return posts;
}

const form = (page: Page) => page.locator("form[data-stock-alert]");
// The sold-out variant is the rose one of the Jar: a size is a pair of radios, light colour and size.
const sold_out_option = (page: Page) => page.getByRole("radio", { name: /rose/ });
const jar = (page: Page) => page.getByRole("radio", { name: /^Jar\b/ });

async function choose_sold_out_size(page: Page) {
  await page.goto(CONFIGURABLE);
  await jar(page).click();
  await sold_out_option(page).click();
  await expect(page).toHaveURL(new RegExp(`variant=${SOLD_OUT_SIZE}`));
  await expect(form(page)).toBeVisible();
}

async function fill(page: Page, { consent = true } = {}) {
  await form(page).getByRole("textbox", { name: "Email address" }).fill(EMAIL);
  if (consent) await form(page).locator("[data-stock-alert-consent] button").click();
}

const submit = (page: Page) => form(page).getByRole("button", { name: "Notify me when available" }).click();

for (const [project, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 780 }],
] as const) {
  test.describe(project, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await with_key(page);
      await stock(page, () => [SOLD_OUT_SIZE]);
    });

    test("a sold-out size is selectable and shows the form", async ({ page }) => {
      await page.goto(`${CONFIGURABLE}?variant=${VARIANTS.in_stock}`);
      await expect(sold_out_option(page)).toBeEnabled();
      await expect(sold_out_option(page)).toHaveClass(/line-through/);
      await sold_out_option(page).click();
      await expect(form(page)).toBeVisible();
      await expect(form(page)).toHaveAttribute("data-stock-alert-state", "idle");
      await expect(form(page)).toContainText(SOLD_OUT_LABEL);
      await expect(page.locator("[data-buy-area]").getByRole("button", { name: "Out of stock" })).toHaveCount(0);
    });

    test("a valid request posts the selected SKU and shows the saved state, also after a reload", async ({ page }) => {
      const posts = await subscriptions(page, () => 201);
      await choose_sold_out_size(page);
      await fill(page);
      await submit(page);
      await expect(page.locator('[data-stock-alert-state="saved"] [role=status]')).toContainText(
        `We will email you when ${SOLD_OUT_LABEL} is back.`,
      );
      await expect(page.locator("[data-stock-alert-consent]")).toHaveCount(0);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toMatchObject({
        email: EMAIL,
        sku: SOLD_OUT_SIZE,
        language: LANGUAGE,
        country: expect.any(String),
        consent: true,
        consent_text: expect.stringContaining("I agree to get one email when this product is back in stock"),
      });
      expect(posts[0].consent_text).not.toContain("{privacy}");

      await page.reload();
      await expect(page.locator('[data-stock-alert-state="saved"]')).toBeVisible();
      // Remembered from before: shown, not announced again.
      await expect(page.locator('[data-stock-alert-state="saved"] [role=status]')).toHaveCount(0);
      await page.getByRole("button", { name: "Use another address" }).click();
      await expect(form(page)).toBeVisible();
    });

    test("the phone bar offers the request and scrolls to the form", async ({ page }) => {
      test.skip(project !== "phone", "the sticky bar is a phone control");
      await choose_sold_out_size(page);
      await page.mouse.wheel(0, 4000);
      const trigger = page.locator("[data-buy-bar] [data-stock-alert-trigger]");
      await expect(trigger).toBeVisible();
      await trigger.click();
      await expect(form(page)).toBeInViewport();
    });
  });
}

test.describe("answers", () => {
  test.beforeEach(async ({ page }) => {
    await with_key(page);
  });

  test("without the consent the request is invalid and nothing is posted", async ({ page }) => {
    await stock(page, () => [SOLD_OUT_SIZE]);
    const posts = await subscriptions(page, () => 201);
    await choose_sold_out_size(page);
    await fill(page, { consent: false });
    await submit(page);
    await expect(form(page)).toHaveAttribute("data-stock-alert-state", "invalid");
    await expect(form(page).locator("[role=alert]")).toContainText("accept the consent");
    expect(posts).toHaveLength(0);
  });

  test("409 re-reads the stock and brings the buy button back", async ({ page }) => {
    let restocked = false;
    await stock(page, () => (restocked ? [] : [SOLD_OUT_SIZE]));
    await subscriptions(page, () => {
      restocked = true;
      return 409;
    });
    await choose_sold_out_size(page);
    await fill(page);
    await submit(page);
    await expect(page.locator("[data-buy-area]").getByRole("button", { name: "Add to cart" })).toBeEnabled();
    await expect(form(page)).toHaveCount(0);
  });

  test("429 shows the throttled message and keeps the form filled", async ({ page }) => {
    await stock(page, () => [SOLD_OUT_SIZE]);
    await subscriptions(page, () => 429);
    await choose_sold_out_size(page);
    await fill(page);
    await submit(page);
    await expect(form(page).locator("[role=alert]")).toHaveText("Too many requests. Try again later.");
    await expect(form(page).getByRole("textbox", { name: "Email address" })).toHaveValue(EMAIL);
  });

  test("a filled honeypot posts nothing and shows the saved state", async ({ page }) => {
    await stock(page, () => [SOLD_OUT_SIZE]);
    const posts = await subscriptions(page, () => 201);
    await choose_sold_out_size(page);
    await fill(page);
    await form(page)
      .locator('input[name="website"]')
      .evaluate((el: HTMLInputElement) => (el.value = "http://spam"));
    await submit(page);
    await expect(page.locator('[data-stock-alert-state="saved"]')).toBeVisible();
    expect(posts).toHaveLength(0);
  });

  test("with every size sold out and none chosen, the area asks for a choice", async ({ page }) => {
    await stock(page, () => "all");
    await page.goto(CONFIGURABLE);
    await expect(page.locator('[data-stock-alert-state="choose"]')).toBeVisible();
    await jar(page).click();
    await sold_out_option(page).click();
    await expect(form(page)).toBeVisible();
  });

  test("a product without variants and sold out shows the form", async ({ page }) => {
    const posts = await subscriptions(page, () => 201);
    await page.goto(SOLD_OUT);
    await expect(form(page)).toBeVisible();
    await fill(page);
    await submit(page);
    await expect(page.locator('[data-stock-alert-state="saved"]')).toBeVisible();
    expect(posts[0]).toMatchObject({ sku: PRODUCTS.sold_out.sku });
  });

  test("keyboard only: from the picker to the saved state", async ({ page }) => {
    await stock(page, () => [SOLD_OUT_SIZE]);
    await subscriptions(page, () => 201);
    await page.goto(`${CONFIGURABLE}?variant=${VARIANTS.in_stock}`);
    // Hydrated and the stock has answered: the radios react to keys now.
    await expect(page.locator("[data-product-page]")).toHaveAttribute("data-stock", "in");
    await page.getByRole("radio", { name: /amber/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(sold_out_option(page)).toBeFocused();
    // Space checks the focused radio (a no-op when the arrow already did).
    await page.keyboard.press("Space");
    await expect(sold_out_option(page)).toBeChecked();
    await expect(form(page)).toBeVisible();
    // The picker is two radio groups (light colour, size): the first Tab lands on the size group's chosen radio.
    await page.keyboard.press("Tab");
    await expect(jar(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(form(page).getByRole("textbox", { name: "Email address" })).toBeFocused();
    await page.keyboard.type(EMAIL);
    await page.keyboard.press("Tab");
    await expect(form(page).getByRole("checkbox")).toBeFocused();
    await page.keyboard.press("Space");
    const button = form(page).getByRole("button", { name: "Notify me when available" });
    await expect(async () => {
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused({ timeout: 500 });
    }).toPass({ timeout: 5_000 });
    await page.keyboard.press("Enter");
    // The form is gone: focus moves to the announcement, not to the top of the page.
    await expect(page.locator('[data-stock-alert-state="saved"] [role=status]')).toBeFocused();
  });

  test("a signed-in customer has the address prefilled", async ({ page, request }) => {
    const email = await test_account(request, "stock-alert");
    await login(page, email);
    await page.goto(SOLD_OUT);
    await expect(form(page).getByRole("textbox", { name: "Email address" })).toHaveValue(email);
  });
});

test("without the key a sold-out size stays disabled and no form shows", async ({ page }) => {
  // The proxy sets the `sa_key` cookie from the channel's key on every visit: this case needs a channel without one.
  test.skip(!!has_stock_alerts_key, `channel ${CHANNEL} has an API_STOCK_ALERTS_KEY`);
  await stock(page, () => [SOLD_OUT_SIZE, PRODUCTS.sold_out.sku]);
  await page.goto(`${CONFIGURABLE}?variant=${VARIANTS.in_stock}`);
  await expect(page.getByRole("radio", { name: /amber/ })).toBeEnabled();
  await expect(sold_out_option(page)).toBeDisabled();
  await page.goto(SOLD_OUT);
  await expect(page.locator("[data-buy-area]").getByRole("button", { name: "Out of stock" })).toBeDisabled();
  await expect(page.locator("[data-stock-alert]")).toHaveCount(0);
});

// Live: the backend saves the request (plan 05 reads it back in the admin and the signup mail).
test("the real backend saves a request", async ({ page }) => {
  test.skip(!has_stock_alerts_key, `channel ${CHANNEL} has no API_STOCK_ALERTS_KEY`);
  await page.goto(SOLD_OUT);
  await fill(page);
  const [response] = await Promise.all([page.waitForResponse(SUBSCRIBE), submit(page)]);
  expect(response.status()).toBe(201);
  await expect(page.locator('[data-stock-alert-state="saved"]')).toBeVisible();
});
