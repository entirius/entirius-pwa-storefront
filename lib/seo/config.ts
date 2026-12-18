// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import appConfig, { SITE_URL, SITE_NAME, SEO } from "@/_CONFIG/app.config.json";
import type { SeoTransform } from "./transforms";

export { SITE_URL, SITE_NAME };

// ------------------------------------------------------------
// Context passed to the builders — non-field, cross-cutting values (route
// segment) used to assemble canonical/OG/JSON-LD URLs.
// ------------------------------------------------------------
export type SEO_CONTEXT = {
  country: string;
  url_key?: string;
  // Listing page from `?page=`: from 2 on the canonical names it.
  page?: number;
  // hreflang → address of the page in the other profiles (lib/seo/alternates.ts).
  languages?: Record<string, string>;
};

// ------------------------------------------------------------
// Field mapping is config-owned. Each entry is a tuple:
//   [outKey, source, transform?]
// where `source` is a dot-path into the RAW api object (numeric indices ok,
// e.g. "brands.0.name") or an array of dot-paths used as a fallback chain,
// and `transform` (optional) names the operation(s) of ./transforms.ts run on
// each candidate: the first non-empty result wins ("", [] and null are empty).
// ------------------------------------------------------------
export type SeoField = [string, string | string[], SeoTransform?];

export const SEO_FIELDS = SEO as unknown as Record<string, SeoField[]>;

// Dot-walk a raw object: get_path(p, "brands.0.name").
export function get_path(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (acc, key) => (acc == null ? undefined : (acc as Record<string, unknown>)[key]),
      obj,
    );
}

// ------------------------------------------------------------
// Optional `JSON_LD` key of app.config.json: the WebSite node of the home page and the names / profiles of the
// Organization. Every value is validated here, so a wrong entry is dropped and never reaches the markup.
// ------------------------------------------------------------
export type JsonLdSettings = { WEBSITE?: unknown; ALTERNATE_NAMES?: unknown; SAME_AS?: unknown };

export const JSON_LD_SETTINGS: JsonLdSettings = (appConfig as { JSON_LD?: JsonLdSettings | null }).JSON_LD ?? {};

const non_empty = (list: string[]) => (list.length ? list : undefined);

// Non-empty trimmed strings in the given order, without `exclude` and without duplicates; `undefined` when none is left.
export function text_list(value: unknown, exclude?: string): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const names = value.filter((item): item is string => typeof item === "string").map((item) => item.trim());
  return non_empty(names.filter((name, i) => name && name !== exclude && names.indexOf(name) === i));
}

// Absolute `https://host...` URLs only (no space, no backslash), in the given order; `undefined` when none is left.
export function https_urls(value: unknown): string[] | undefined {
  const valid = (url: string) => /^https:\/\/[^\s\\/][^\s\\]*$/i.test(url) && URL.canParse(url);
  return non_empty((text_list(value) ?? []).filter(valid));
}
