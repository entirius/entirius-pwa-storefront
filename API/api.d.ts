// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

type TOKENS = { access_token: string; refresh_token: string };

// register routes to catch refresh_on
type ROUTE_POLICY = {
  // Statuses that trigger a refresh and a retry. A route with it also sends the customer's token as
  // `Authorization: Bearer <token>` (over any `Authorization` of `default_headers`) whenever there is one.
  refresh_on?: number[];
  optional_refresh?: boolean; // a guest without a token goes on without it instead of failing `no-access-token`
  default_querys?: string[];
  // `[header, access_key]` sends the value of `get_<access_key>()` as it is (none when it is null or empty);
  // an object is a header map sent as it is.
  default_headers?: ([string, string] | Record<string, string | null>)[];
  shared_cache?: boolean; // public GET, the same answer for every visitor: cached across requests (SHARED_CACHE_SECONDS)
};

type API_ACCESS = {
  get_language?: () => string | null;
  get_currency?: () => string | null;
  get_country?: () => string | null;
  get_channel?: () => string | null;
  get_access_token?: () => string | null;
  get_refresh_token?: () => string | null;
  get_user_id?: () => string | null;
  get_cart_id?: () => string | null;
  get_channel_checkout_key?: () => string | null;
  get_contact_forms_key?: () => string | null;
  get_newsletter_key?: () => string | null;
  get_agreements_key?: () => string | null;
  get_stock_alerts_key?: () => string | null;
  set_tokens?: (tokens: TOKENS) => void | Promise<void>;
  clear_tokens?: () => void | Promise<void>;
};

type API_ERROR = { message: string; status?: number; body?: unknown };
type API_META = { status: number; headers: Headers };

interface COOKIE_ACCESS {
  get(name: string): string | null;
  set?(name: string, value: string): void;    // opcjonalne
  delete?(name: string): void;     
}

type API_REQUEST_INIT = RequestInit & {
  // Arrays repeat the param (?k=a&k=b), objects go JSON-encoded, empty values are left out.
  querys?: Record<string, unknown>;
  headers?: Record<string, string | null>;
  // Path segments of this call (an order id, a slug) appended to the route: FETCH_METHOD(ROUTE, { suffix: [id] })
  // → `ROUTE<id>/`. The route's own policy applies; `__X__` placeholders are session values only.
  suffix?: (string | number)[];
};

export {
  API_REQUEST_INIT,
  COOKIE_ACCESS,
  API_ERROR,
  API_META,
  ROUTE_POLICY,
  TOKENS,
  API_ACCESS,
};
