// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pure on purpose: `next.config.ts` loads this file.
// Next's default `htmlLimitedBots` list plus plain Googlebot (not in the default): these bots get the
// metadata in the first `<head>` instead of streamed into `<body>`. Setting the option replaces the default,
// so the default is copied here (next/dist/shared/lib/router/utils/html-bots.js); html-limited-bots.test.ts
// compares it with the installed Next.
export const NEXT_DEFAULT_HTML_LIMITED_BOTS_SOURCE =
  "[\\w-]+-Google|Google-[\\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight";

export const HTML_LIMITED_BOTS = new RegExp(`${NEXT_DEFAULT_HTML_LIMITED_BOTS_SOURCE}|Googlebot`, "i");
