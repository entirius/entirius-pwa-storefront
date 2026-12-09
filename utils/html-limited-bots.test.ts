// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS, NEXT_DEFAULT_HTML_LIMITED_BOTS_SOURCE } from "./html-limited-bots";

const GOOGLEBOT_DESKTOP = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const GOOGLEBOT_SMARTPHONE =
  "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const CHROME_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MOBILE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const LIGHTHOUSE_MOBILE =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse";
const LIGHTHOUSE_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Chrome-Lighthouse";

describe("HTML_LIMITED_BOTS", () => {
  it.each([
    ["Googlebot desktop", GOOGLEBOT_DESKTOP],
    ["Googlebot smartphone", GOOGLEBOT_SMARTPHONE],
  ])("matches plain %s", (_name, ua) => {
    expect(HTML_LIMITED_BOTS.test(ua)).toBe(true);
  });

  it.each([
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0)",
    "Storebot-Google/1.0",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Bingbot",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)",
    "facebookexternalhit/1.1",
    "Twitterbot/1.0",
    "Mozilla/5.0 (compatible; DuckDuckBot-Https/1.1)",
  ])("still matches the default-list bot %s", (ua) => {
    expect(HTML_LIMITED_BOTS.test(ua)).toBe(true);
  });

  it.each([
    ["Chrome desktop", CHROME_DESKTOP],
    ["mobile Safari", MOBILE_SAFARI],
  ])("does not match %s", (_name, ua) => {
    expect(HTML_LIMITED_BOTS.test(ua)).toBe(false);
  });

  it.each([
    ["Lighthouse mobile", LIGHTHOUSE_MOBILE],
    ["Lighthouse desktop", LIGHTHOUSE_DESKTOP],
  ])("keeps %s as Next's default does", (_name, ua) => {
    expect(HTML_LIMITED_BOTS.test(ua)).toBe(true);
  });

  it("copies the default list of the installed Next", () => {
    const require = createRequire(import.meta.url);
    const { HTML_LIMITED_BOT_UA_RE } = require("next/dist/shared/lib/router/utils/html-bots");
    expect(NEXT_DEFAULT_HTML_LIMITED_BOTS_SOURCE).toBe(HTML_LIMITED_BOT_UA_RE.source);
  });
});
