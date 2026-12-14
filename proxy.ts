// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { NextRequest } from "next/server";
import geo_CF_helper, { profile_from_path } from "@/utils/cookies-setter.helper";
import { NextResponse } from "next/server";
// ------------------------------ ---- - ----- -- - - - --

import channels from "@/_CONFIG/channels.config.json";
import app_config from "@/_CONFIG/app.config.json";
import { build_csp, make_nonce, merge_sources, type CspSources } from "@/lib/csp";
import { GOOGLE_MAPS, GOOGLE_MAPS_CSP } from "@/lib/delivery-points/config";
import { DEFAULT_PROFILE } from "@/lib/profile-path";
import { blog_page_exists, catalog_page_exists, localized_catalog_key, route_exists } from "@/utils/route-exists";


// The channel's keys the browser sends itself (channels.config.json), by cookie. Client-visible by design.
// - ch_key: x-api-key of the cart and checkout API (a guest-checkout key);
// - cf_key: X-API-KEY of the enquiry and notify forms; without it the forms are not offered;
// - nl_key: X-API-KEY of the newsletter subscription; optional, like cf_key;
// - ag_key: X-API-KEY of the agreements recorded with an order and at signup; without it a guest order still goes
//   through, but its agreements are not recorded (django-agreements >= 3.0.1);
// - sa_key: X-API-KEY of the back-in-stock request; without it a sold-out size stays disabled.
type ChannelKeyField = "API_CHECKOUT_KEY" | "API_CONTACT_FORMS_KEY" | "API_NEWSLETTER_KEY" | "API_AGREEMENTS_KEY" | "API_STOCK_ALERTS_KEY";
const CHANNEL_KEYS: Record<string, ChannelKeyField> = {
  ch_key: "API_CHECKOUT_KEY",
  cf_key: "API_CONTACT_FORMS_KEY",
  nl_key: "API_NEWSLETTER_KEY",
  ag_key: "API_AGREEMENTS_KEY",
  sa_key: "API_STOCK_ALERTS_KEY",
};

// The attributes of the browser's own cookie writes (API/access/api.client-access.ts).
const CLIENT_COOKIE = { path: "/", maxAge: 60 * 60 * 24 * 30, secure: true, sameSite: "lax" } as const;

export default async function proxy(request: NextRequest) {
  const { ct, lg, cr, ch, visited, geo } = geo_CF_helper(request);

  // Content-Security-Policy with a fresh nonce: on the request, where Next.js reads the nonce for its scripts while
  // rendering, and on the response (finish).
  const csp = build_csp({
    nonce: make_nonce(),
    dev: process.env.NODE_ENV === "development",
    api_base_url: app_config.API_BASE_URL,
    site_url: app_config.SITE_URL,
    // The pickup point map adds Google's sources only when it is configured.
    extra: merge_sources((app_config as { CSP?: CspSources }).CSP, GOOGLE_MAPS ? GOOGLE_MAPS_CSP : undefined),
  });
  const request_headers = new Headers(request.headers);
  request_headers.set("content-security-policy", csp);

  const pathname = request.nextUrl.pathname;
  const country_from_path = profile_from_path(pathname);

  // One address per page: the `default` profile lives without a prefix (`/catalog/x`), so `/default/...` is
  // sent there for good.
  if (country_from_path === DEFAULT_PROFILE) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(`/${DEFAULT_PROFILE}`.length) || "/";
    return NextResponse.redirect(url, 301);
  }

  // First visit of the home page: off to the profile of the visitor's country (302, the target differs per
  // visitor). Only `/`: any other address shows its own country to everybody, crawlers included.
  if (pathname === "/" && !visited && geo && geo !== "default") {
    const url = request.nextUrl.clone();
    url.pathname = `/${geo}`;
    return NextResponse.redirect(url, 302);
  }

  const finish = (res: NextResponse) => {
    if (!res.headers.has("content-security-policy")) res.headers.set("content-security-policy", csp);
    // ct, lg, cr and ch are the visitor's choices (the locale switch writes them from the browser); the proxy writes one
    // only where it decided another value than the request carried (the profile's default for a missing cookie, a
    // corrected one), with the attributes the browser's own writes have. Echoing the request's value would bring an
    // old language or currency back from a response that was in flight during a switch, and would turn the 30-day
    // cookie into a session cookie on every page.
    for (const [name, value] of Object.entries({ ct, lg, cr, ch })) {
      if (value && request.cookies.get(name)?.value !== value) res.cookies.set(name, value, CLIENT_COOKIE);
    }
    // The channel's client-visible keys, written like the choices above: only where the request holds another value,
    // so a response from the previous channel cannot leave the new `ch` with its keys. They are session cookies: a
    // missing one is written again by the next response.
    if (ch) {
      const config = (channels as Record<string, Partial<Record<ChannelKeyField, string>>>)[ch] ?? {};
      for (const [name, field] of Object.entries(CHANNEL_KEYS)) {
        const key = config[field];
        const held = request.cookies.get(name)?.value;
        if (key && held !== key) res.cookies.set(name, key);
      }
    }
    // at/rt/uid belong to the session handlers of app/session/ (rt HttpOnly); never re-emit them here. Nor `cid`: the
    // browser owns it (the cart sync and the merge at login set and drop it). A response echoing the value its
    // request carried would bring back a cart id the browser dropped or replaced while the request was in flight,
    // and the prefetches of a page's links are always in flight when it logs out or logs in.
    return res;
  };

  // Unknown product, category or CMS page: the page streams its body with 200 before it could call notFound(), so
  // a missing address is rewritten here to the not-found route (app/[customer_country]/not-found-route) with 404.
  const is_document = !request.headers.get("rsc");
  if (is_document && ch) {
    const rest = pathname.split("/").filter(Boolean).slice(country_from_path ? 1 : 0);
    const ctx = { channel: ch, language: lg, currency: cr, country: ct };
    const not_found = () => {
      const url = request.nextUrl.clone();
      const profile = country_from_path ?? DEFAULT_PROFILE;
      url.pathname = `/${profile}/not-found-route`;
      return finish(NextResponse.rewrite(url, { status: 404, request: { headers: request_headers } }));
    };
    if (!(await route_exists(rest, ctx))) return not_found();

    // A category written with another language's key (`/pl/catalog/chairs`): to the active language's key.
    // Always 302: the target depends on the visitor's language cookie, and a cached 301 (kurtki -> jackets)
    // would loop against the reverse 302 after a language switch (ERR_TOO_MANY_REDIRECTS).
    const key = await localized_catalog_key(rest, ctx);
    if (key) {
      const url = request.nextUrl.clone();
      const parts = pathname.split("/");
      parts[country_from_path ? 3 : 2] = encodeURIComponent(key);
      url.pathname = parts.join("/");
      return finish(NextResponse.redirect(url, 302));
    }

    // A category page past the last one (`?page=` beyond its products, with its filters): the same 404.
    if (!(await catalog_page_exists(rest, request.nextUrl.searchParams, ctx))) return not_found();
    // The blog's list or an author's posts past the last page, or a page number that is none (`?page=abc`): the same.
    if (!(await blog_page_exists(rest, request.nextUrl.searchParams, ctx))) return not_found();
  }

  // A country in the path: its own pages. No country: the `default` profile, whose addresses carry no prefix
  // (LinkDynamic). Never the visitor's country: the same address must show the same page to everybody.
  if (country_from_path) return finish(NextResponse.next({ request: { headers: request_headers } }));
  const url = request.nextUrl.clone();
  url.pathname = `/${DEFAULT_PROFILE}${pathname}`;
  return finish(NextResponse.rewrite(url, { request: { headers: request_headers } }));
}

// ------------------------------ ---- - ----- -- - - - --
export const config = {
  matcher: [
    // Prefetch requests are rewritten too: without the country segment the router would cache the tree of
    // another route (/catalog/x read as country "catalog"), and the page it then shows never loads.
    // `_next` is excluded whole, not per-subpath: it is Next's own namespace and includes the dev HMR
    // endpoint (`_next/webpack-hmr` / `_next/turbopack-hmr`), which carries no file extension and so slipped
    // past the `.*\..*` guard. Geo-rewriting it breaks the HMR connection and the dev client falls back to
    // reloading the page in a loop. `session/` holds the auth route handlers (lib/session.ts).
    "/((?!api|_next|session/|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)",
  ],
};
