// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test, type Page } from "@playwright/test";
import { CATEGORIES } from "./support/dataset";

// The desktop menu has its own header row: hover opens a panel, a mouse click leaves it alone, touch and keyboard
// toggle it. Every category offers the way to its collective page.
// Seed: Moods > Calm (> Silence, Breath, Rain outside the window), Joy; next to it Occasions.

const { menu_root: ROOT, menu_branch: BRANCH, menu_leaf: LEAF, menu_sibling: SIBLING, menu_other_root: NEIGHBOUR } = CATEGORIES;
const trigger = (page: Page, name: string) => page.locator("header").getByRole("button", { name, exact: true });
const panel = (page: Page) => page.locator('[data-slot="navigation-menu-viewport"]');

async function open_home(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-slot="navigation-menu-trigger"]');
    return el && Object.keys(el).some((key) => key.startsWith("__reactProps"));
  });
}

async function center(page: Page, name: string) {
  const box = await trigger(page, name).boundingBox();
  if (!box) throw new Error(`no trigger ${name}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// A real pointer path: a straight line that takes `ms`.
async function glide(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, ms: number) {
  const steps = Math.max(2, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await page.waitForTimeout(ms / steps);
  }
}

test.describe("with a mouse", () => {
  test("hover opens the whole branch with one request, right under the row", async ({ page }) => {
    await open_home(page);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("parent_url_key")) requests.push(request.url());
    });

    await trigger(page, ROOT.name).hover();
    await expect(trigger(page, ROOT.name)).toHaveCSS("cursor", "pointer");
    await expect(panel(page).getByRole("link", { name: LEAF.name })).toBeVisible();
    await expect(panel(page).getByRole("link", { name: SIBLING.name, exact: true })).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain(`parent_url_key=${ROOT.url_key}`);

    const row = await trigger(page, ROOT.name).boundingBox();
    const top = await panel(page).boundingBox();
    expect(top!.y - (row!.y + row!.height)).toBeLessThanOrEqual(1);
  });

  for (const wait of [0, 400]) {
    test(`a click ${wait} ms after arriving leaves the panel open`, async ({ page }) => {
      await open_home(page);
      const url = page.url();
      await trigger(page, ROOT.name).hover();
      await page.waitForTimeout(wait);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(400);
      await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "open");
      await expect(panel(page)).toBeVisible();
      expect(page.url()).toBe(url);
    });
  }

  for (const ms of [200, 500, 1000]) {
    test(`the way to the first link keeps the panel (${ms} ms)`, async ({ page }) => {
      await open_home(page);
      await trigger(page, ROOT.name).hover();
      const link = panel(page).getByRole("link", { name: BRANCH.name, exact: true });
      await expect(link).toBeVisible();
      const box = await link.boundingBox();
      await glide(page, await center(page, ROOT.name), { x: box!.x + 20, y: box!.y + box!.height / 2 }, ms);
      await page.waitForTimeout(300);
      await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "open");
      await expect(link).toBeVisible();
    });
  }

  test("a quick pass over the neighbouring trigger does not switch the panel", async ({ page }) => {
    await open_home(page);
    await trigger(page, ROOT.name).hover();
    await expect(panel(page).getByRole("link", { name: SIBLING.name, exact: true })).toBeVisible();
    // Direct moves: a timed path would wait on the neighbour longer than the 120 ms it takes to switch on purpose.
    const neighbour = await center(page, NEIGHBOUR.name);
    await page.mouse.move(neighbour.x, neighbour.y);
    await page.mouse.move(neighbour.x, neighbour.y + 70);
    await page.waitForTimeout(300);
    await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "open");
    await expect(panel(page).getByRole("link", { name: SIBLING.name, exact: true })).toBeVisible();
  });

  test("moving to another trigger switches the panel without a blink", async ({ page }) => {
    await open_home(page);
    await trigger(page, ROOT.name).hover();
    await expect(panel(page).getByRole("link", { name: SIBLING.name, exact: true })).toBeVisible();
    await page.evaluate(() => {
      const store = window as unknown as { __gone: number };
      store.__gone = 0;
      const tick = () => {
        // The trigger's state, not the panel's presence: a closing panel stays in the DOM for its exit animation.
        if (!document.querySelector('[data-slot="navigation-menu-trigger"][data-state="open"]')) store.__gone++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await trigger(page, NEIGHBOUR.name).hover();
    await expect(trigger(page, NEIGHBOUR.name)).toHaveAttribute("data-state", "open");
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => (window as unknown as { __gone: number }).__gone)).toBe(0);
  });

  test("the panel leads to the collective category", async ({ page }) => {
    await open_home(page);
    await trigger(page, ROOT.name).hover();
    await panel(page).getByRole("link", { name: `View all in ${ROOT.name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/catalog/${ROOT.url_key}$`));
    await expect(page.getByRole("heading", { level: 1, name: ROOT.name })).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
  });
});

test("the keyboard toggles the panel", async ({ page }) => {
  await open_home(page);
  await trigger(page, ROOT.name).focus();
  await page.keyboard.press("Enter");
  await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "open");
  await expect(panel(page).getByRole("link", { name: `View all in ${ROOT.name}` })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "closed");
});

test.describe("on a tablet", () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

  test("a tap toggles the panel", async ({ page }) => {
    await open_home(page);
    await trigger(page, ROOT.name).tap();
    await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "open");
    await expect(panel(page).getByRole("link", { name: `View all in ${ROOT.name}` })).toBeVisible();
    await trigger(page, ROOT.name).tap();
    await expect(trigger(page, ROOT.name)).toHaveAttribute("data-state", "closed");
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("every level of the hamburger leads to its collective category", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: ROOT.name }).click();
    await expect(sheet.getByRole("link", { name: `View all in ${ROOT.name}` })).toHaveAttribute("href", new RegExp(`/catalog/${ROOT.url_key}$`));

    await sheet.getByRole("button", { name: BRANCH.name, exact: true }).click();
    await sheet.getByRole("link", { name: `View all in ${BRANCH.name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/catalog/${BRANCH.url_key}$`));
    await expect(sheet).toBeHidden();
  });
});
