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
import { catalog_page_exists, localized_catalog_key, route_exists } from "@/utils/route-exists";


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
    if (ch) {
      // ch_key = the channel's checkout API key (x-api-key for the cart/checkout
      // API). Non-HttpOnly on purpose: client components read it via document.cookie
      // to build requests. It is a guest-checkout key, already client-visible by design.
      const key = (channels as Record<string, { API_CHECKOUT_KEY?: string }>)[ch]
        ?.API_CHECKOUT_KEY;
      if (key) res.cookies.set("ch_key", key);
      // cf_key = the channel's contact-forms key (X-API-KEY of the enquiry and notify forms). Optional:
      // without it the forms are not offered. Client-visible by design, like the checkout key.
      const forms_key = (channels as Record<string, { API_CONTACT_FORMS_KEY?: string }>)[ch]
        ?.API_CONTACT_FORMS_KEY;
      if (forms_key) res.cookies.set("cf_key", forms_key);
      // nl_key = the channel's newsletter key (X-API-KEY of the subscription). Optional, like cf_key.
      const newsletter_key = (channels as Record<string, { API_NEWSLETTER_KEY?: string }>)[ch]
        ?.API_NEWSLETTER_KEY;
      if (newsletter_key) res.cookies.set("nl_key", newsletter_key);
      // ag_key = the channel's agreements key (X-API-KEY of the agreements recorded with an order). Optional: without
      // it a guest order still goes through, but its agreements are not recorded (django-agreements >= 3.0.1).
      const agreements_key = (channels as Record<string, { API_AGREEMENTS_KEY?: string }>)[ch]
        ?.API_AGREEMENTS_KEY;
      if (agreements_key) res.cookies.set("ag_key", agreements_key);
      // sa_key = the channel's stock-alerts key (X-API-KEY of the "tell me when it is back" request). Optional:
      // without it a sold-out size stays disabled and no request is offered.
      const stock_alerts_key = (channels as Record<string, { API_STOCK_ALERTS_KEY?: string }>)[ch]
        ?.API_STOCK_ALERTS_KEY;
      if (stock_alerts_key) res.cookies.set("sa_key", stock_alerts_key);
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
