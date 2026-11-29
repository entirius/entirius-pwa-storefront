// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { cache } from "react";
import type { create_api } from "@/API/api.context";
import { API_CATEGORIES_ROUTE, API_PRODUCTS_ROUTE } from "@/API/api.routes";
import countries from "@/_CONFIG/countries.config.json";
import { LANGUAGES } from "@/lib/languages";
import { DEFAULT_PROFILE } from "@/lib/profile-path";

type Api = ReturnType<typeof create_api>;
type Rows = { results?: { url_keys?: Record<string, string> }[] } | null;
export type KeyKind = "catalog" | "product";
export type LinkTarget = { kind: KeyKind; key: string };

// An address the editor typed that leaves the shop's own routes alone: `http(s):`, `mailto:`, `tel:`, `//host` and a
// bare `#fragment`. `//host`, `/\host` and `\\host` are protocol-relative: a browser takes them off the shop. Any
// other scheme (`javascript:`, `data:`) is no link: it stays a path of the shop.
const ABSOLUTE = /^(https?:|mailto:|tel:|[/\\]{2}|#)/i;
const PROFILES = Object.keys(countries).filter((profile) => profile !== DEFAULT_PROFILE);

export function is_absolute_link(url: string): boolean {
  return ABSOLUTE.test(url);
}

// The shop path of an internal link: a leading slash, and no country profile prefix (`/pl/catalog/x` → `/catalog/x`,
// `/pl` → `/`): <Link> adds the visitor's profile back, so a prefix typed in the CMS would double.
export function shop_path(url: string): string {
  const path = url.startsWith("/") ? url : `/${url}`;
  const [, head, tail = ""] = path.match(/^\/([^/?#]+)(.*)$/) ?? [];
  if (!head || !PROFILES.includes(head)) return path;
  // `/pl//evil.example` would become `//evil.example`, an address off the shop: keep it as typed.
  if (/^[/\\]{2}/.test(tail)) return path;
  return tail.startsWith("/") ? tail : `/${tail}`;
}

// A catalog or a product in an internal link: the editor's convention (`/p/<key>`, `/c/<key>`) or the whole route
// (`/product/<key>`, `/catalog/<key>`); `rest` is the query and fragment after the key. Path segments after the
// key are dropped (neither route has any), as the shorthand always did. A page that merely starts with the letter
// (`/pricing`, `/contact`) is no target.
export function parse_internal(url: string): { kind: KeyKind; key: string; rest: string } | null {
  if (is_absolute_link(url)) return null;
  const [, route, key = "", , rest = ""] =
    shop_path(url).match(/^\/(product|catalog|p|c)(?:\/([^/?#]*))?((?:\/[^?#]*)?)([?#].*)?$/) ?? [];
  if (!route) return null;
  return { kind: route === "p" || route === "product" ? "product" : "catalog", key, rest };
}

// What a CMS button points at, when it points at a catalog or a product: the `catalog` / `product` types, and
// the `/c/<key>` / `/p/<key>` convention or whole route of the `internal` type. null for every other button.
export function link_target(type: string | undefined, url: string | undefined): LinkTarget | null {
  if (!url) return null;
  if (type === "catalog" || type === "product") return { kind: type, key: url };
  if (type !== "internal") return null;
  const parsed = parse_internal(url);
  return parsed?.key ? { kind: parsed.kind, key: parsed.key } : null;
}

// CMS buttons carry the url key of one language (the one the editor typed). The shop answers both, but only the
// active language's key is the canonical address, so links are rewritten to it. Any trouble: the given key.
async function category_key(api: Api, key: string, language: string): Promise<string | null> {
  for (const lg of [language, ...LANGUAGES.filter((l) => l !== language)]) {
    const [error, response] = await api.FETCH_METHOD(API_CATEGORIES_ROUTE, { querys: { url_key: key, language: lg } });
    const row = error ? null : (response as Rows)?.results?.[0];
    if (row) return row.url_keys?.[language] ?? null;
  }
  return null;
}

async function product_key(api: Api, key: string, language: string): Promise<string | null> {
  const [error, response] = await api.FETCH_METHOD(API_PRODUCTS_ROUTE, { querys: { url_key: key, page_size: 1 } });
  return error ? null : ((response as Rows)?.results?.[0]?.url_keys?.[language] ?? null);
}

// The active language's url key, once per request (React.cache compares the arguments with Object.is: strings).
export const load_url_key = cache(async (api: Api, language: string, kind: KeyKind, key: string): Promise<string> => {
  const found = await (kind === "catalog" ? category_key(api, key, language) : product_key(api, key, language));
  return found ?? key;
});

// Every catalog / product button of a CMS document, so the page can resolve them on the server.
export function link_keys(node: unknown, found: Map<string, LinkTarget> = new Map()): LinkTarget[] {
  if (Array.isArray(node)) node.forEach((n) => link_keys(n, found));
  else if (node && typeof node === "object") {
    const { type, url } = node as { type?: string; url?: unknown };
    const target = link_target(type, typeof url === "string" ? url : undefined);
    if (target) found.set(`${target.kind}:${target.key}`, target);
    Object.values(node).forEach((n) => link_keys(n, found));
  }
  return [...found.values()];
}
