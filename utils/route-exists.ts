// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import channels from "@/_CONFIG/channels.config.json";
import { make_static_access } from "@/API/access/api.static-access";
import { create_api } from "@/API/api.context";
import {
  API_CATEGORIES_ROUTE,
  API_CMS_BLOG_AUTHORS_ROUTE,
  API_CMS_BLOG_POST_ROUTE,
  API_CMS_LEGAL_PAGE_ROUTE,
  API_CMS_STATIC_PAGE_ROUTE,
  API_PRODUCTS_ROUTE,
} from "@/API/api.routes";
import { LAYOUT_ROUTE_PREFIX } from "@/app/_components/layout-slots/api.query";
import { BLOG_PAGE_SIZE } from "@/lib/blog-paths";
import { resolve_language } from "@/lib/i18n/catalogues";
import { CATALOG_PAGE_SIZE, listing_filters, page_param, stable_key } from "@/lib/list-params";
import { LANGUAGES } from "@/lib/languages";
import { with_stock_first } from "@/lib/stock-sort";

// Existence check behind real 404 status codes. The page itself cannot answer 404: the response is
// streamed (200) before the page runs, so notFound() only swaps the body. proxy.ts asks here before
// the request reaches the page.
//
// Answers are cached in memory for a minute (positive and negative), at most MAX_ENTRIES of them, and
// concurrent asks for the same address share one lookup. Any doubt (unknown channel, API down, timeout,
// unexpected answer) counts as "exists": the page then decides, as it did before.
const TTL_MS = 60_000;
const TIMEOUT_MS = 2_000;
const MAX_ENTRIES = 1_000;
// The API's largest page_size (products/ schema): a larger `limit` gets pages of this size.
const MAX_PAGE_SIZE = 100;
// `keys`: a category's url key per language ({en: "chairs", pl: "krzesla"}), for the redirect to the active one.
type Answer = { exists: boolean; keys?: Record<string, string> };
const cache = new Map<string, Answer & { until: number }>();
const pending = new Map<string, Promise<Answer>>();

// First path segments that are app routes, not CMS pages (catch-all `(builder)/[[...slug]]`).
// A new top-level app route must be added here (except not-found-route, the proxy's 404 target: listed here,
// a direct visit would answer 200).
const APP_ROUTES = new Set([
  "cart",
  "checkout",
  "profile",
  "user-handler",
  "reset-password",
  "newsletter",
  "stock-alert",
  "stylesheets",
  "catalog",
  "product",
  "search",
  "blog",
]);

// Whether a first path segment is an app route: a CMS page with that route is not reachable as a page.
export const is_app_route = (segment: string) => APP_ROUTES.has(segment);

const CHANNELS = new Set(Object.keys(channels));

// The request's profile, as the page will see it (cookies set by proxy.ts).
export type RouteContext = {
  channel: string;
  language?: string | null;
  currency?: string | null;
  country?: string | null;
};

type Api = ReturnType<typeof create_api>;

type Hit = { exists: boolean; rows?: { url_keys?: Record<string, string> | null }[] };

async function ask(
  api: Api,
  route: string,
  querys: Record<string, string>,
  listing_key: string,
  suffix?: string[],
): Promise<Hit> {
  try {
    const [error, body] = await api.FETCH_METHOD<Record<string, unknown>>(route, {
      querys,
      suffix,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (error) return { exists: error.status !== 400 && error.status !== 404 };
    const list = body?.[listing_key] ?? body;
    return Array.isArray(list) ? { exists: list.length > 0, rows: list } : { exists: true };
  } catch {
    return { exists: true };
  }
}

async function lookup(kind: string, key: string, ctx: RouteContext): Promise<Answer> {
  const api = create_api(make_static_access(ctx));
  if (kind === "product") {
    return { exists: (await ask(api, API_PRODUCTS_ROUTE, { url_key: key, page_size: "1" }, "results")).exists };
  }
  if (kind === "catalog") {
    // url_key is matched per language: a category exists when any language of any profile has it.
    const hits = await Promise.all(
      LANGUAGES.map((language) => ask(api, API_CATEGORIES_ROUTE, { url_key: key, language }, "results")),
    );
    const keys = hits.flatMap((hit) => hit.rows ?? []).find((row) => row.url_keys)?.url_keys ?? undefined;
    return { exists: hits.some((hit) => hit.exists), keys };
  }
  if (kind === "blog") {
    // In any language: the page shows a post written in another one.
    return { exists: (await ask(api, API_CMS_BLOG_POST_ROUTE, { routes: key, limit: "1", page: "1" }, "data")).exists };
  }
  if (kind === "blog-author") {
    return { exists: (await ask(api, API_CMS_BLOG_AUTHORS_ROUTE, {}, "data", [key])).exists };
  }
  const page_query = { routes: key, limit: "1", page: "1" };
  if ((await ask(api, API_CMS_STATIC_PAGE_ROUTE, page_query, "data")).exists) return { exists: true };
  // A legal page (terms, privacy policy) is served at its route like a static page.
  return { exists: (await ask(api, API_CMS_LEGAL_PAGE_ROUTE, page_query, "data")).exists };
}

function remember(cache_key: string, answer: Answer) {
  cache.delete(cache_key);
  cache.set(cache_key, { ...answer, until: Date.now() + TTL_MS });
  // Map keeps insertion order: the first entries are the oldest.
  for (const old of cache.keys()) {
    if (cache.size <= MAX_ENTRIES) break;
    cache.delete(old);
  }
}

// The cached answer for cache_key, or else run's (concurrent asks share one run).
async function remembered(cache_key: string, run: () => Promise<Answer>): Promise<Answer> {
  const hit = cache.get(cache_key);
  if (hit && hit.until > Date.now()) return hit;
  if (hit) cache.delete(cache_key);

  let running = pending.get(cache_key);
  if (!running) {
    running = run()
      .then((found) => {
        remember(cache_key, found);
        return found;
      })
      .finally(() => pending.delete(cache_key));
    pending.set(cache_key, running);
  }
  return running;
}

// Path segments arrive percent-encoded (`regal%C5%82`); the API engine encodes the key itself.
function decode(segment: string | undefined): string | undefined | null {
  if (segment === undefined) return undefined;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null; // malformed escape: no answer
  }
}

async function answer(segments: string[], ctx: RouteContext): Promise<Answer & { kind?: string; key?: string }> {
  const [first, second, third] = segments.slice(0, 3).map(decode);
  if (first === null || second === null || third === null) return { exists: true };
  if (!first) return { exists: true }; // home
  if (first.startsWith(LAYOUT_ROUTE_PREFIX)) return { exists: false }; // layout slots are not pages (the proxy answers 404)
  // `/blog/<slug>` is a post, `/blog/authors/<slug>` an author (`/blog/authors` alone: a post called "authors").
  const author = first === "blog" && second === "authors" && !!third;
  const kind = author
    ? "blog-author"
    : first === "product" || first === "catalog" || (first === "blog" && second)
      ? first
      : APP_ROUTES.has(first)
        ? null
        : "page";
  const key = kind === "page" ? first : author ? third : second;
  if (!kind || !key) return { exists: true };
  if (!CHANNELS.has(ctx.channel)) return { exists: true }; // a channel this shop does not serve: the page decides

  const cache_key = `${ctx.channel}|${kind}|${key}`;
  return { ...(await remembered(cache_key, () => lookup(kind, key, ctx))), kind, key };
}

// `segments`: the path without the country segment, as in the URL. Returns false only for a known-missing
// address.
export async function route_exists(segments: string[], ctx: RouteContext): Promise<boolean> {
  return (await answer(segments, ctx)).exists;
}

// For a category address written with another language's key (`/pl/catalog/chairs`): the active language's
// key (`krzesla`). null when the key is already the active one, or nothing is known.
export async function localized_catalog_key(segments: string[], ctx: RouteContext): Promise<string | null> {
  const found = await answer(segments, ctx);
  if (found.kind !== "catalog" || !found.exists || !ctx.language) return null;
  const target = found.keys?.[ctx.language];
  return target && target !== found.key ? target : null;
}

// Whether a products/ page has an item. Only an empty list answers false: an error, a timeout or an unexpected
// answer leaves the page to decide.
async function has_product(api: Api, querys: Record<string, unknown>): Promise<boolean> {
  try {
    const [error, body] = await api.FETCH_METHOD<{ results?: unknown }>(API_PRODUCTS_ROUTE, {
      querys,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return Boolean(error) || !Array.isArray(body?.results) || body.results.length > 0;
  } catch {
    return true;
  }
}

// For a category address with `?page=` 2 or more: whether that page of the listing, with the request's filters, has
// any product. The page's own products query (catalog api.query.ts), asked for the page's first item alone
// (`page_size=1`, its position as the page number): the API answers a page past the last one with an empty list.
// `search`: the request's query string.
export async function catalog_page_exists(
  segments: string[],
  search: URLSearchParams,
  ctx: RouteContext,
): Promise<boolean> {
  const page = page_param(search.get("page") ?? undefined);
  const size = page_param(search.get("limit") ?? CATALOG_PAGE_SIZE);
  if (page < 2 || size < 1 || size > MAX_PAGE_SIZE) return true;
  const found = await answer(segments, ctx);
  if (found.kind !== "catalog" || !found.exists || !found.key) return true;

  // As the page reads its searchParams: a repeated param is a list.
  const params = Object.fromEntries(
    [...new Set(search.keys())].map((name) => {
      const values = search.getAll(name);
      return [name, values.length > 1 ? values : values[0]];
    }),
  );
  const options = {
    category: found.key,
    page: String((page - 1) * size + 1),
    page_size: "1",
    ...listing_filters(params),
  };
  const cache_key = `${ctx.channel}|catalog-page|${ctx.language}|${ctx.currency}|${ctx.country}|${stable_key(options)}`;
  const api = create_api(make_static_access(ctx));
  const run = async () => ({ exists: await has_product(api, with_stock_first(options)) });
  return (await remembered(cache_key, run)).exists;
}

// Whether a page of blog posts has any. contentdb answers a page past the last one with 404 (and the first page of
// none with an empty list); any other error, a timeout or an unexpected answer leaves the page to decide.
async function has_post(api: Api, querys: Record<string, string>): Promise<boolean> {
  try {
    const [error, body] = await api.FETCH_METHOD<{ data?: unknown }>(API_CMS_BLOG_POST_ROUTE, {
      querys,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (error) return error.status !== 404;
    return !Array.isArray(body?.data) || body.data.length > 0;
  } catch {
    return true;
  }
}

// For the blog's list (`/blog`, a category tab) or an author's page with `?page=`: whether that page has a post. A
// page number the page cannot read (`?page=abc`, `?page=0`) is missing without asking; from page 2 on, the page's own
// query (blog/api.query.ts: the page language as get_i18n resolves it, the tab's category, the author) is asked for
// the page's first post alone (`limit=1`, its position as the page number). Whether the author exists is
// route_exists's answer.
export async function blog_page_exists(
  segments: string[],
  search: URLSearchParams,
  ctx: RouteContext,
): Promise<boolean> {
  const [first, second, third, ...more] = segments.map(decode);
  const list = first === "blog" && second === undefined;
  const author = first === "blog" && second === "authors" && !!third && more.length === 0;
  if (!list && !author) return true;
  const page = page_param(search.get("page") ?? undefined);
  if (page === 0) return false;
  if (page < 2 || !CHANNELS.has(ctx.channel)) return true;

  const language = resolve_language(ctx.language);
  // As the page reads it: the first value, trimmed; empty = every category.
  const category = list ? (search.get("category_url_key") ?? "").trim() : "";
  const querys = {
    language,
    page: String((page - 1) * BLOG_PAGE_SIZE + 1),
    limit: "1",
    ...(category && { category_url_key: category }),
    ...(author && third && { author: third }),
  };
  const cache_key = `${ctx.channel}|blog-page|${stable_key(querys)}`;
  const api = create_api(make_static_access(ctx));
  return (await remembered(cache_key, async () => ({ exists: await has_post(api, querys) }))).exists;
}

// Test hook: the cache is module state.
export function clear_route_cache() {
  cache.clear();
  pending.clear();
}
