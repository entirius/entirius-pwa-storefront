// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";
import { CMS } from "./support/dataset";

// CMS pages from the seeded ContentDB documents: every core_type the editor
// produces renders (no "Unknown CMS component" placeholder under DEBUG_MODE),
// and CMS links follow the editor's convention (a product or a category by its key).

for (const { path, heading, text } of CMS.pages) {
  test(`CMS page ${path} renders its sections`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeAttached();
    await expect(page.getByText(text).first()).toBeVisible();
    await expect(page.getByText("Unknown CMS component")).toHaveCount(0);
  });
}

// The demo shop's pages hold no accordion tile (its FAQ is the faq module's, not a CMS section).
test.fixme("accordion tiles expand on the contact page", async ({ page }) => {
  await page.goto("/contact");
  const question = page.getByRole("button", { name: "How can I reach support?" });
  await expect(question).toHaveAttribute("aria-expanded", "false");
  await question.click();
  await expect(question).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/Email us at/)).toBeVisible();
});

// The home page's buttons carry whole paths (`/product/SC-ZIM-001`, `/catalog/zestawy`); the storefront turns them
// into `/product/roduct` and `/catalog/atalog` (resolve_internal of lib/cms/links.ts reads `/p` and `/c` off the
// front of `/product/...` and `/catalog/...`).
test.fixme("a CMS product link opens the product page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: CMS.home.product_link.label }).click();
  await expect(page).toHaveURL(new RegExp(`/product/${CMS.home.product_link.url_key}$`));
  await expect(page.getByRole("heading", { level: 1, name: CMS.home.product_link.name })).toBeVisible();
});

test("home page sections: banner, moods, product sliders, workshop", async ({ page }) => {
  await page.goto("/");
  const section = (name: string) =>
    page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name }) });

  await expect(page.getByRole("heading", { level: 2, name: CMS.home.hero })).toBeVisible();

  const moods = section(CMS.home.moods.title);
  await expect(moods.getByRole("heading", { level: 3 })).toHaveText(CMS.home.moods.names);
  await expect(moods.getByRole("link", { name: CMS.home.moods.link })).toHaveAttribute("href", CMS.home.moods.href);

  // Category sliders list product cards.
  for (const { title, cards } of CMS.home.sliders) {
    await expect(section(title).locator('a[href^="/product/"]')).toHaveCount(cards);
  }

  const workshop = section(CMS.home.workshop.title);
  await expect(workshop.getByRole("link", { name: CMS.home.workshop.link })).toHaveAttribute("href", CMS.home.workshop.href);
});

test("footer link columns come from the CMS", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.getByRole("heading", { level: 2 })).toHaveText(CMS.footer.columns);
  await footer.getByRole("link", { name: CMS.footer.link.label }).click();
  await expect(page).toHaveURL(new RegExp(`${CMS.footer.link.path}$`));
  await expect(page.getByRole("heading", { level: 1, name: CMS.pages[1].heading })).toBeAttached();
});
