// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// context/Api/API.config.ts
import { API_BASE_URL } from "@/_CONFIG/app.config.json";
import { SESSION_REFRESH_PATH } from "@/lib/session";
import { _LOGGER } from "@/lib/logger";
import {
  ROUTE_POLICY,
  API_ERROR,
  API_ACCESS,
  API_META,
  API_REQUEST_INIT,
} from "./api.d";
import { API_ROUTES_POLICY, SHARED_CACHE_SECONDS } from "./api.routes";

// Session-scoped abort, shared across every create_api instance. A logout runs inside end_session(): every request in
// flight and the token refresh are cancelled, and no refresh starts until the logout is over. Otherwise a request that
// 401s mid-logout refreshes with the refresh token not yet cleared and signs the customer back in. A fresh controller
// lets the guest requests after the logout work.
let session_controller = new AbortController();
let session_ending = 0;
export async function end_session(logout: () => Promise<void>) {
  session_ending += 1;
  session_controller.abort();
  session_controller = new AbortController();
  try {
    await logout();
  } finally {
    session_ending -= 1;
  }
}

// ------------------------------------------------------------
// ------------------------------------------------------------

// 2) Template → regex (CHANNEL = one path segment)
function template_to_regex(pattern: string): RegExp {
  const esc = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const seg = esc.replace(/__\w+__/g, "[^/]+"); // match any placeholder like __FOO__ as one segment
  return new RegExp("^" + seg + "(?:$|[/?#])");
}
// longest-prefix match (covers /user_address/12)
function pick_policy(path: string): ROUTE_POLICY | undefined {
  let best: { key: string; policy: ROUTE_POLICY } | undefined;
  for (const [key, policy] of Object.entries(API_ROUTES_POLICY)) {
    if (template_to_regex(key).test(path)) {
      if (!best || key.length > best.key.length)
        best = { key, policy: policy as ROUTE_POLICY };
    }
  }
  return best?.policy;
}

// The call's own segments after the route: `orders/` + ["0200000052"] → `orders/0200000052/`. Each one is
// encoded, so a value stays one segment; an empty one throws rather than turning `orders/<id>/` into the list.
function append_suffix(path: string, suffix: API_REQUEST_INIT["suffix"]): string {
  if (!suffix?.length) return path;
  const segments = suffix.map((segment) => {
    if (segment === "") throw new Error("empty-route-suffix");
    return encodeURIComponent(String(segment));
  });
  return `${path.endsWith("/") ? path : `${path}/`}${segments.join("/")}/`;
}

// Cached across requests (see SHARED_CACHE_SECONDS): an allowlisted route, a plain GET, no credentials and no
// cache mode chosen by the caller. A request with a token, a cookie or an API key is never shared.
const PRIVATE_HEADER = /^(authorization|cookie|x-api-key)$/i;
function is_shared(policy: ROUTE_POLICY | undefined, init: API_REQUEST_INIT, headers: Record<string, string>) {
  if (!policy?.shared_cache || init.cache) return false;
  if (init.method && init.method.toUpperCase() !== "GET") return false;
  return !Object.keys(headers).some((name) => PRIVATE_HEADER.test(name));
}

// ------------------------------------------------------------
// ------------------------------------------------------------
// ------------------------------------------------------------
// ------------------------------------------------------------
export function create_fetch_engine(access: API_ACCESS) {
  if (!access) {
    throw new Error("access is not defined");
  }
  let refreshing_promise: Promise<void> | null = null;

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // ------------------------------------------------------------

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // ------------------------------------------------------------

  // map special placeholders to resolvers.
  // you can extend this map (e.g., '__USER_ID__': () => access.get_user_id?.())
  // null = the value is known to be empty (resolves to ""), undefined = no value at all (the request fails).
  const special_param_resolvers: Record<string, () => string | null | undefined> = {
    __CHANNEL__: () => access.get_channel?.(),
    __USER_ID__: () => access.get_user_id?.(),
    __CHANNEL_CHECKOUT_KEY__: () => access.get_channel_checkout_key?.(),
    __CART_ID__: () => access.get_cart_id?.(),
  };

  // The access getter behind a default query or header (`language` → get_language), if there is one.
  const access_getter = (key: string) => {
    const getter = (access as Record<string, unknown>)[`get_${key}`];
    return typeof getter === "function" ? (getter as () => unknown) : undefined;
  };

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  async function resolver_special_params_if_needed(
    path: string,
  ): Promise<string> {
    const placeholders = path.match(/__\w+__/g) || [];
    let out = path;

    for (const ph of placeholders) {
      const resolver = special_param_resolvers[ph];

      // 1) explicit resolver
      let val = resolver ? resolver() : undefined;

      // 2) implicit fallback: __FOO__ → try get_foo() or access.foo
      // if (val == null) {
      //   const key = ph.slice(2, -2).toLowerCase(); // "__CHANNEL__" => "channel"
      //   const getter_name = `get_${key}`;
      //   const getter = access_getter(key);
      //   val = getter ? await getter() : undefined;
      // }

      if (val === undefined) throw new Error(`missing-route-param:${ph}`);
      if (val === null) val = "";
      // Cookie values: encoded, so a forged one stays a single path segment (`../../x` cannot climb).
      out = out.replace(new RegExp(ph, "g"), encodeURIComponent(String(val)));
      // delete doubled slashes that could appear in the path because of last params could be empty
      out = out.replace(/([^:])\/\//g, "$1/");
    }

    return out;
  }

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // helper function to convert params to query string
  async function to_query_string(
    default_querys: string[],
    init_querys: API_REQUEST_INIT["querys"],
  ): Promise<string> {
    const querys: [string, string][] = [];

    // init querys should be an object
    // they could override default querys so be careful
    if (init_querys && typeof init_querys === "object") {
      for (const [key, value] of Object.entries(init_querys)) {
        // Skip null/undefined and empty string values
        if (value == null || value === "") {
          continue;
        }

        // Skip empty plain objects
        if (
          typeof value === "object" &&
          !Array.isArray(value) &&
          value !== null
        ) {
          if (Object.keys(value).length === 0) {
            continue;
          }
        }

        // Arrays map to repeated query params: ?key=a&key=b
        if (Array.isArray(value)) {
          // Remove empty elements within arrays
          const compacted = value.filter(
            (v) =>
              !(
                v == null ||
                v === "" ||
                (typeof v === "object" &&
                  v !== null &&
                  Object.keys(v).length === 0)
              ),
          );
          if (compacted.length === 0) {
            continue;
          }
          for (const v of compacted) {
            const normalized =
              typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);
            querys.push([key, normalized]);
          }
          continue;
        }

        // Plain objects are JSON-encoded into a single param value
        if (typeof value === "object" && value !== null) {
          querys.push([key, JSON.stringify(value)]);
          continue;
        }

        // Primitives go as-is
        querys.push([key, String(value)]);
      }
    }
    // default querys sould be simple from access
    // like language, country, currency, channel
    // single key value pair
    if (default_querys && Array.isArray(default_querys)) {
      for (const query of default_querys) {
        // if querys already has this query, skip
        if (querys.find(([k]) => k === query)) continue;
        // ------------------------------------------------------------
        // ------------------------------------------------------------
        const getter = access_getter(query);

        if (!getter) {
          _LOGGER({
            message: "Cannot find getter for query => ",
            type: "error",
            print: { query, getter, access },
          });
          continue;
        }
        const access_query = await getter();
        // No value (a visitor without a `lg` cookie): no query, not `language=null`.
        if (access_query == null) continue;
        querys.push([query, String(access_query)]);
      }
    }

    // if no querys, return empty string
    if (!querys.length) return "";
    // ------------------------------------------------------------
    // ------------------------------------------------------------
    // other querys should be converted to query string
    // ------------------------------------------------------------
    // ------------------------------------------------------------

    const querys_string = new URLSearchParams(querys).toString();

    return `${querys_string ? `?${querys_string}` : ""}`;
  }

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // helper function to build headers from:
  // - route default_headers (tuples + objects)
  // - init.headers (overrides defaults)
  // - extra headers (e.g. Authorization)
  async function to_headers(
    default_headers: ROUTE_POLICY["default_headers"],
    init_headers: API_REQUEST_INIT["headers"],
    extra_headers: Record<string, string>,
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};

    // 1) from route default_headers
    if (default_headers && Array.isArray(default_headers)) {
      for (const item of default_headers) {
        // Tuple: [header_key, access_key]
        if (Array.isArray(item) && item.length === 2) {
          const [header_key, access_key] = item;
          const getter = access_getter(access_key);

          if (!getter) {
            _LOGGER({
              message: "Cannot find getter for header => ",
              type: "error",
              print: { header_key, access_key, access },
            });
            continue;
          }

          const value = await getter();
          // if value is null/undefined, skip this header
          if (value == null) continue;

          // The accounts and checkout services take a customer's token as `Bearer <token>`, never raw; an empty
          // cookie is no token (a bare `Bearer ` would cost a 401 before the refresh).
          if (header_key.toLowerCase() === "authorization") {
            if (value !== "") headers[header_key] = `Bearer ${value}`;
            continue;
          }
          headers[header_key] = String(value);
          continue;
        }

        // Object: complete header map, used as-is (no access lookup)
        if (item && typeof item === "object" && !Array.isArray(item)) {
          for (const [key, value] of Object.entries(item)) {
            if (value == null) continue;
            headers[key] = String(value);
          }
        }
      }
    }

    // 2) init.headers overrides defaults
    if (init_headers && typeof init_headers === "object") {
      for (const [key, value] of Object.entries(init_headers)) {
        // if null/undefined, remove/skip header
        if (value == null) {
          delete headers[key];
          continue;
        }
        headers[key] = String(value);
      }
    }

    // 3) extra headers (e.g. Authorization) override everything
    for (const [key, value] of Object.entries(extra_headers || {})) {
      if (value == null) continue;
      headers[key] = String(value);
    }

    return headers;
  }

  async function _REFRESH_TOKEN() {
    if (session_ending) throw new Error("session-ending");
    if (!refreshing_promise) {
      _LOGGER({
        message: "REFRESHING TOKEN ++++++++ ",
        type: "warning",
      });
      refreshing_promise = (async () => {
        // In the browser the refresh token is HttpOnly: the storefront's /session/refresh refreshes with it and
        // sets the new tokens as cookies, which the retried request then reads.
        if (typeof window !== "undefined") {
          const res = await fetch(SESSION_REFRESH_PATH, { method: "POST", signal: session_controller.signal });
          if (!res.ok) {
            _LOGGER({ message: "REFRESH FAILED => ", type: "error", print: res.status });
            throw Object.assign(new Error("refresh-failed"), { status: res.status });
          }
          _LOGGER({ message: "REFRESH SUCCESSFUL => ", type: "success" });
          return;
        }
        const rt = access.get_refresh_token?.();
        const channel = access.get_channel?.();
        if (!rt) {
          _LOGGER({
            message: "NO REFRESH TOKEN (clearing tokens) => ",
            type: "info",
            print: rt,
          });
          access.clear_tokens?.();
          throw new Error("no-refresh-token");
        }

        if (!channel) {
          _LOGGER({
            message: "CANNOT FIND CHANNEL (clearing tokens) => ",
            type: "info",
            print: channel,
          });
          access.clear_tokens?.();
          throw new Error("no-channel");
        }

        _LOGGER({
          message: "REFRESH ATTEMPT => ",
          type: "info",
          print: { channel, rt },
        });
        // ------------------------------------------------------------
        const URL = `/api/accounts/v1/${channel}/customer/tokens/refresh/`;
        const body: RequestInit = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh: rt }),
        };
        // ------------------------------------------------------------
        _LOGGER({
          message: "REFRESH PAYLOAD => ",
          type: "info",
          print: { body, URL },
        });

        // ------------------------------------------------------------
        const res = await fetch(`${API_BASE_URL}${URL}`, {
          ...(body as RequestInit),
          signal: session_controller.signal,
        });

        if (!res.ok) {
          const err = await res.json();
          _LOGGER({
            message: "REFRESH FAILED => ",
            type: "error",
            print: err,
          });
          throw Object.assign(new Error("refresh-failed"), {
            status: res.status,
            body: err,
          });
        }
        // ------------------------------------------------------------
        // ------------------------------------------------------------
        const { data } = await res.json();
        // ------------------------------------------------------------
        // ------------------------------------------------------------
        const { access: res_acc_token, refresh: res_ref_token } = data;
        access.set_tokens?.({
          access_token: res_acc_token,
          refresh_token: res_ref_token,
        });
        // ------------------------------------------------------------
        // ------------------------------------------------------------

        _LOGGER({
          message: "REFRESH SUCCESSFUL => ",
          type: "success",
          print: { data },
        });
      })().finally(() => (refreshing_promise = null));
    }
    return refreshing_promise;
  }

  async function fetch_builder(path: string, init: API_REQUEST_INIT = {}) {
    // The policy is the route's, picked before the call's own segments are appended.
    const policy = pick_policy(path);
    path = append_suffix(await resolver_special_params_if_needed(path), init.suffix);

    const querys = await to_query_string(
      policy?.default_querys || [],
      init.querys,
    );


    // if refresh_on is true, get the access token
    const at = policy?.refresh_on ? access.get_access_token?.() : null;

    if (!at && policy?.refresh_on && !policy?.optional_refresh) {
      _LOGGER({
        message: "NO ACCESS TOKEN PROVIDED",
        type: "warning",
      });
      throw new Error("no-access-token");
    }
    const headers = await to_headers(
      policy?.default_headers || [],
      init.headers || {},
      policy?.refresh_on && at ? { Authorization: `Bearer ${at}` } : {},
    );
    // ------------------------------------------------------------
    _LOGGER({
      message: "FULL REQUEST => ",
      type: "info",
      print: {
        path: `${API_BASE_URL}${path}${querys}`,
        ...init,
        headers,
        querys, policy,
      },
    });

    // const base = typeof window === "undefined" ? API_BASE_URL : "";
    return fetch(`${API_BASE_URL}${path}${querys ? `${querys}` : ""}`, {
      ...init,
      ...(is_shared(policy, init, headers) && { next: { revalidate: SHARED_CACHE_SECONDS } }),
      headers,
      // A caller's own signal (e.g. a timeout) counts too; logout still cancels everything.
      signal: init.signal ? AbortSignal.any([session_controller.signal, init.signal]) : session_controller.signal,
    });
  }

  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // describe the function
  // @param path: string
  // @param init?: API_REQUEST_INIT
  // @returns [API_ERROR | undefined, T | undefined, API_META | undefined]  it will handle the refresh token if needed
  // additionally it will handle the query string if needed
  // pass querys in init.querys

  // f.e.
  // const [error, response, meta] = await FETCH_METHOD('/api/matrix/v2/__CHANNEL__/categories/', { querys: { language: "PL" } })
  // if you want to pass multiple languages, you can pass an array in querys
  // const [error, response, meta] = await FETCH_METHOD('/api/matrix/v2/__CHANNEL__/categories/', { querys: { language: ['PL', 'EN'] } })

  // special PARAMS (like __CHANNEL__) will be resolved by the function
  // so you can pass __CHANNEL__ in path; they are session values only

  // segments of one call (an id, a slug) go in init.suffix, after the route, under the route's policy
  // const [error, order] = await FETCH_METHOD(API_CART_ORDERS_ROUTE, { suffix: [order_id] })

  // set it in policy
  // if refresh_on is true, it will handle the refresh token if needed

  return async function FETCH_METHOD<T>(
    path: string,
    init?: API_REQUEST_INIT,
  ): Promise<[API_ERROR | undefined, T | undefined, API_META | undefined]> {
    const policy = pick_policy(path);
    const do_req = () => fetch_builder(path, init);


    // Catch build-time errors like: missing-route-param, no-access-token, etc.
    let res: Response | undefined;
    try {
      res = await do_req();
    } catch (e) {
      const err: API_ERROR = { message: (e as Error)?.message || "request-build-failed" };
      _LOGGER({
        message: "REQUEST BUILD FAILED => ",
        type: "warning",
        print: err,
      });
      return [err, undefined, undefined];
    }
    // for refresh token if needed, we will try to refresh the token
    if (!res.ok && policy?.refresh_on?.includes(res.status)) {
      try {
        await _REFRESH_TOKEN();
        res = await do_req();
      } catch (error) {
        _LOGGER({
          message: "Everything failed => ",
          type: "error",
          print: error,
        });

        access.clear_tokens?.();
        const failed = error as { message?: string; status?: number } | undefined;
        const err: API_ERROR = {
          message: failed?.message || "refresh-failed",
          status: failed?.status,
        };
        return [err, undefined, undefined];
      }
    }

    const meta: API_META | undefined = res
      ? { status: res.status, headers: res.headers }
      : undefined;

    if (!res.ok) {
      let body: unknown;
      try {
        body = await res.json();
      } catch {}
      const err: API_ERROR = {
        message: (body as { message?: string } | undefined)?.message || `HTTP ${res.status}`,
        status: res.status,
        body,
      };
      _LOGGER({ message: "REQUEST ERROR => ", type: "error", print: err });
      return [err, undefined, meta];
    }

    // 204 No Content (DELETE) has no body: parsing it would throw past the [error, data] contract.
    const data = (res.status === 204 ? undefined : await res.json()) as T;

    _LOGGER({
      message: "REQUEST SUCCESSFUL => ",
      type: "success",
      print: null,
    });

    return [undefined, data, meta];
  };
}
