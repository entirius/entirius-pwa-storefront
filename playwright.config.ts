// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { defineConfig, devices } from "@playwright/test";
import app_config from "./_CONFIG/app.config.json";
import { LANGUAGE } from "./tests/e2e/support/dataset";

// E2E runs against a live backend (see AGENTS.md → Testing). The storefront is
// started on demand, or reused when `pnpm dev` is already up on SITE_URL.
const BASE_URL = app_config.SITE_URL;

// The specs read the storefront's English text; the `default` profile answers in Polish until the `lg` cookie says
// otherwise (the test dataset's shop is Polish), so every context starts with it.
const STORAGE_STATE = {
  cookies: [
    { name: "lg", value: LANGUAGE, domain: new URL(BASE_URL).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const },
  ],
  origins: [],
};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // The local backend is Django's dev server (one process): with Playwright's default (half the CPUs)
  // the specs' cart, login and order calls queue up and time out. `--workers=N` still overrides.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "list",
  use: {
    baseURL: BASE_URL,
    storageState: STORAGE_STATE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chrome",
      // The locally installed Google Chrome — no bundled browser download.
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
