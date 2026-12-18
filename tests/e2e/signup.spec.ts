// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { pl } from "@entirius/storefront-sdk/i18n/messages/pl";
import { PRIVACY_CONSENT } from "./support/account";
import { link_path, mail } from "./support/mail";
import { MAIL, PROFILE } from "./support/dataset";

// Registration with the e-mail confirmation, as a customer goes through it: the
// form in the account sheet, the signup confirmation mail, its link to
// /user-handler, then signing in.

const PASSWORD = "E2e-Signup-2026!";

test("a new customer registers, confirms the e-mail and signs in", async ({ page, request }) => {
  const email = `e2e-signup-${Date.now()}@example.com`;

  await page.goto("/");
  await page.locator("header").getByRole("button", { name: "Sign in" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Register" }).click();
  await expect(sheet.getByRole("heading", { name: "Create account" })).toBeVisible();
  await sheet.getByLabel("Email", { exact: true }).fill(email);
  await sheet.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await sheet.getByLabel("Confirm password").fill(PASSWORD);
  await sheet.getByLabel(PRIVACY_CONSENT).check();
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet.getByText("Account created — check your email to confirm, then sign in.")).toBeVisible();

  const path = link_path(await mail(request, email, MAIL.signup), "user-handler");
  expect(path, "activation link in the mail").not.toBeNull();
  await page.goto(path!);
  await expect(page.getByRole("heading", { name: "Verification complete" })).toBeVisible();

  await page.locator("header").getByRole("button", { name: "Sign in" }).click();
  await sheet.getByLabel("Email", { exact: true }).fill(email);
  await sheet.getByLabel("Password").fill(PASSWORD);
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText(email)).toBeVisible();
});

test("a broken activation link says the verification failed", async ({ page }) => {
  await page.goto("/user-handler?key=not-a-key&uid=00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "Verification failed" })).toBeVisible();
});

// The agreements' wording comes from django_agreements with links such as `<a href="/privacy" target="_blank">`:
// under a profile with a prefix they open the document of that profile, still in a new tab. The `pl` profile is
// Polish only, so the sheet's labels come from the Polish catalogue.
test("the register form's agreement links keep the visitor's profile", async ({ page }) => {
  await page.goto(`/${PROFILE.polish}`);
  await page.locator("header").getByRole("button", { name: pl["header.sign_in"] as string }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: pl["auth.register"] as string }).click();
  // Both register agreements (privacy, marketing) link the privacy policy.
  const privacy = sheet.locator(`a[href="/${PROFILE.polish}/privacy"]`);
  await expect(privacy.first()).toBeVisible();
  for (const link of await privacy.all()) await expect(link).toHaveAttribute("target", "_blank");
  await expect(sheet.locator('a[href="/privacy"]')).toHaveCount(0);
});
