// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from "@playwright/test";

// The demo channel's journal is eight CMS pages (/dziennik-*) linked from the /blog page: not blog posts (no byline,
// authors or categories), so blog.spec.ts stays skipped (BLOG in support/dataset.ts). The pages must all open.
const JOURNAL_PAGES = 8;

test("the blog page links the journal's pages and each of them opens", async ({ page, request }) => {
  await page.goto("/blog");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const links = page.locator('main a[href^="/dziennik-"]');
  await expect(links).toHaveCount(JOURNAL_PAGES);
  const hrefs = await links.evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href") ?? ""));
  expect(new Set(hrefs).size).toBe(JOURNAL_PAGES);
  for (const href of hrefs) {
    const response = await request.get(href);
    expect(response.status(), href).toBe(200);
    expect(await response.text(), href).not.toContain("Unknown CMS component");
  }
});
