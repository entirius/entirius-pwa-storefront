// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The query string of a list page (a category, search results, the blog), read the same way by the pages and by
// proxy.ts (utils/route-exists.ts asks whether a category page has products). Pure on purpose: the proxy loads it,
// so nothing of React or of a route's own module belongs here.

// The listing's filter, sort and range params as the query string carries them: q_<idx>, s_<idx>, r_<idx>.
export type ListingFilters = Record<`${"q" | "s" | "r"}_${string}`, string | string[]>;

// A category page's products per page when the address carries no `limit`.
export const CATALOG_PAGE_SIZE = "16";

// `?page=` of a list as a page number (a repeated parameter counts once): 1 when absent, 0 for anything but a whole
// number from 1 that JavaScript holds exactly.
export function page_param(value: string | string[] | undefined): number {
  const raw = ((Array.isArray(value) ? value[0] : value) ?? "").trim();
  if (raw === "") return 1;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return 0;
  return Number(raw) >= 1 ? Number(raw) : 0;
}

// The listing's filters from the page's query string: q_/s_/r_ params go to the backend as-is (prefix
// kept) — the v2 backend parses them directly, so no strip/nest is needed anymore.
export const listing_filters = (
  search_params: Record<string, string | string[] | undefined>,
): ListingFilters =>
  Object.fromEntries(
    Object.entries(search_params).filter(
      (entry): entry is [string, string | string[]] =>
        ["q_", "s_", "r_"].some((p) => entry[0].startsWith(p)) && entry[1] !== undefined,
    ),
  );

// React.cache() compares arguments with Object.is, so an options object is a
// fresh reference at every call site and never hits. Serializing it with sorted
// keys turns the cache key into a primitive, which makes the dedup hold no
// matter how many places ask for the same page of the same catalog.
export const stable_key = (options: Record<string, unknown>) =>
  JSON.stringify(Object.keys(options).sort().map((k) => [k, options[k]]));
