# Patterns and gotchas

How data is fetched, cached and hydrated, and the traps that cost time before.

## API Layer

Returns `[error, data, meta]` tuples — always destructure, never throw on API errors.

```ts
const api = create_api(await make_server_access()); // RSC/Server Action
const api = create_api(make_client_access());        // Client Component

const [error, data] = await api.FETCH_METHOD(API_PRODUCTS_ROUTE, {
  querys: { category_url_key: 'shoes', page: 1 }  // auto-converted to query string
});
```

Route placeholders `__CHANNEL__`, `__USER_ID__`, `__CART_ID__`, `__CHANNEL_CHECKOUT_KEY__` are session values, resolved from cookies via the access adapter; a route never carries a placeholder for a value of one call. Never call `fetch()` directly — always use `FETCH_METHOD`.

A segment of one call (an order id, a slug, a form type) goes in `suffix`, after the route: `FETCH_METHOD(API_CART_ORDERS_ROUTE, { suffix: [order_id] })` asks `…/orders/<order_id>/`, `{ suffix: [url_key, "variants"] }` on `API_PRODUCTS_ROUTE` asks `…/products/<url_key>/variants/`. The policy is the route's (headers, default query, shared cache), each segment is encoded, and an empty one fails the call. Never concatenate a value onto a route constant: `${ROUTE}${id}/` matches no policy, so it goes out without the route's headers and token.

Shared cache: server fetches of routes marked `shared_cache: true` in `API_ROUTES_POLICY` (categories, contentdb routes / static-page / legal-page / footer / blog posts, categories and authors) are cached across requests for `SHARED_CACHE_SECONDS` (60 s), keyed on the URL, so channel and language must be in the path or query. Add a route there only when it is a public GET whose answer is the same for every visitor: never a cart, customer, checkout or stock route; a request with credentials is never cached anyway.

## PrefetchBoundary

Server Component prefetches TanStack Query data; Client Component reads it via `useQuery` with the same query key (no extra network request).

```tsx
// page.tsx (Server Component)
const api = create_api(await make_server_access());
return (
  <PrefetchBoundary prefetches={[catalog_query(api, opts), products_query(api, opts)]}>
    <ListingPageRuntime kind="category" options={opts} header={header}>
      <ListingPage />
    </ListingPageRuntime>
  </PrefetchBoundary>
);

// listing-runtime.client.tsx ("use client")
const { data } = useQuery(catalog_query(create_api(make_client_access()), opts));
```

Use `seed` on a `PrefetchEntry` to pre-populate individual product cache entries from the list response (avoids redundant fetches on PDP navigation).

## React.cache() Deduplication

Wrap loaders in `React.cache()` (see `api.query.ts` files). `cache()` keys on function identity + arguments, compared with `Object.is`. Two rules follow, and **both** are required:

1. Pass the **same** `api` instance to all loaders in a request — use `get_server_api()` (`lib/seo/server-api.ts`) rather than calling `create_api()` again. A second instance is a different reference and misses the cache.
2. The `cache()`d function must take **primitives**, never an options object. `Object.is({url_key:"x"}, {url_key:"x"})` is `false`, so a literal built at each call site misses every time — three call sites means three requests, even with a shared `api`.

The pattern: keep the cached function private and primitive-keyed, and export a wrapper that preserves the ergonomic options signature.

```ts
const _load_product = cache(async (api: Api, product_url_key: string) =>
  api.FETCH_METHOD(API_PRODUCTS_ROUTE, {
    querys: { url_key: product_url_key, include: "full" },
  }),
);

export const load_product = (api: Api, options: { product_url_key: string }) =>
  _load_product(api, options.product_url_key);
```

For loaders whose options are open-ended (catalog filters, pagination), serialize with sorted keys — see `stable_key()` in `lib/list-params.ts`, next to the other readers of a list's query string (`page_param`, `listing_filters`, `CATALOG_PAGE_SIZE`), which the pages and `proxy.ts` share. A module the proxy loads stays pure: no React, no route module.

A Server Component that has already awaited a response can skip the loader entirely: `product_query(api, options, response)` takes an optional third argument and feeds `PrefetchBoundary` directly.

## Filter URL Convention

Search params use prefixes parsed in `page.tsx` before passing to `PrefetchBoundary`:
- `q_color=red` → filter value
- `s_price=asc` → sort
- `r_price=10&r_price=500` → range

The catalog page's `build_params()` helper strips prefixes before forwarding to the API.

## Translations and prices

- Every interface text goes through a message key: client components `const { t, price } = useI18n()`, server
  components `const { t, price } = await get_i18n()`. `packages/sdk/src/i18n/messages/en.ts` is the source catalogue (key naming
  at its top); every other language (`pl.ts`) is typed against its keys, so a missing key is a type error. Adding
  a language: a file in `packages/sdk/src/i18n/messages/` and one line in `lib/i18n/catalogues.ts`.
- Active language = the `lg` cookie (from `countries.config.json`; the API layer sends the same `language`).
  Unknown language → `en`. Fallback per key: `_CONFIG/messages.config.json` override, language catalogue, `en`.
- Zod schemas hold keys wrapped in `msg("validation.x")`; `<FormMessage>` turns them into text (`text()` passes
  any other string, such as a backend error, through).
- Prices: never build `"12.00 PLN"` by hand. `price(amount, currency)` formats with `Intl.NumberFormat` in the
  active language (`359,00 zł` for pl/PLN, `€549.00` for en/EUR). `NORM_PRICE_DATA` keeps raw
  `{ gross, currency, final_gross?, from? }` (or `null`: price on request); `price_lines(i18n, price)` turns it
  into the list price and the special price.
- Dates follow `i18n.language`; country names `i18n.country(code)`.
- Review checklist for any UI change: no literal text in JSX or in `aria-*`, `placeholder`, `title`, `alt`, `sr-only`,
  toasts, `generateMetadata`; an existing key reused before a new one is added (`grep` `en.ts`); the new key sits in
  `en.ts` and every other language file; no key a client override in `messages.config.json` would collide with
  (a client overrides existing keys by name, so renaming or repurposing a key breaks them silently). Debug-only
  tooling behind `DEBUG_MODE` is exempt.

## Notices

- A short message after an action that has no place of its own on the page goes through
  `notify({ message, params?, title?, tone?, action? })` (`stores/notices.store.ts`): a product added to the cart, a
  saved wishlist item, a wishlist write the account refused, a "+" on a tile that failed. It takes message keys, not
  text, so code outside React (`stores/wishlist-sync.ts`) calls it too; `action` is one button (`{ label, run }`) or
  link (`{ label, href }`) and closes the notice.
- Tones are the status tokens: `positive` (default), `destructive`, `notice`, `informative`. Errors stay 8 s, the rest
  5 s, never while the pointer or the focus is on one; the same message again replaces the one showing; three at most.
  Moving to another page closes them: a notice is about the page it came on.
- The stack sits under the header (`@theme/layout/header`, `layout/notices`): errors in an alert region, then the rest in a status
  region.
- A message that belongs to a form, the cart or a checkout step stays there (`FormError`, the cart's `_errors`, the
  order refusal): a notice is for what has nowhere else to go.

## Gotchas

- `make_server_access()` is async (awaits `cookies()`); `make_client_access()` is sync.
- Pass one `api` instance per request to all loaders — splitting into multiple instances breaks `React.cache()` deduplication and causes duplicate fetches.
- Never give a `cache()`d loader an object argument. `cache()` compares arguments by reference, so `load_x(api, { url_key })` written at three call sites is three cache misses and three network calls — the shared `api` instance does not save you. Key on primitives; see React.cache() Deduplication above.
- `_CONFIG/` must exist before `pnpm dev`/`pnpm build` — JSON imports fail at build time if missing.
- Restart `pnpm dev` after adding a package that is an optional peer of `next` (e.g. `@playwright/test`). pnpm reinstalls `next` under a new `.pnpm/` path, and the running server then fails with `Cannot find module …/next/dist/compiled/jest-worker/processChild.js` and answers 500.
- `API_ROUTES_POLICY` drives default query params and auth headers per route. Adding a new route without a policy entry means no auth headers or language params are injected automatically.
- A route that sends the customer's token needs `refresh_on: [401]` (and `optional_refresh: true` when guests call it too): that is what sends `Authorization: Bearer <token>` and renews an expired token. A `default_headers` pair `[header, access_key]` sends its value as it is for every header, so `["Authorization", "access_token"]` alone sends the raw token, which accounts and checkout do not accept. Never give one header a rule of its own in the fetch engine; the unit tests in `API/api.setup.test.ts` fail both mistakes.
- Filter prefix stripping (`q_`, `s_`, `r_`) happens in `page.tsx`, not in the store. The Zustand `filters.store.ts` initializes from `URLSearchParams` but does not strip prefixes — pages must parse before forwarding to API.
- `ch_key` (channel checkout key) is deliberately non-HttpOnly — client components read it from `document.cookie`. The session cookies are set and cleared only by the route handlers of `app/session/` (`lib/session.server.ts`): `rt` is HttpOnly, so no script reads it, and the browser refreshes through `/session/refresh`; `at` and `uid` stay readable, since the client API layer sends `Authorization` itself. Never re-emit them in the middleware, and never write `rt` from the client.
- Status 404 comes from `proxy.ts`, not from the page: the page streams its body as 200 before `notFound()` runs. So `proxy.ts` asks `utils/route-exists.ts` (API lookup through the API engine with the request's profile for `/product/<key>`, `/catalog/<key>`, `/blog/<slug>`, `/blog/authors/<slug>`, CMS pages, a category page `?page=N` (N from 2) past the last one: document requests only, the page's first product asked alone with the request's filters, an empty list is the only miss, and it fails open; and a page of the blog's list or of an author past the last one: the page's first post asked alone in the language `get_i18n()` resolves, contentdb's 404 or an empty list is the miss, a `?page=` that is no page number misses without asking; 60 s memory cache of at most 1000 answers, one lookup shared by concurrent asks; API trouble or a channel missing from `channels.config.json` counts as "exists") and rewrites a missing address to the not-found route (`/{profile}/not-found-route`) with status 404, which `next start` and the dev server both keep. A new top-level app route must be added to `APP_ROUTES` in `utils/route-exists.ts`, or it is read as a CMS page. The exception is `not-found-route`, the proxy's 404 target: in `APP_ROUTES`, a direct visit would answer 200.
- Category url keys belong to a language (`breath` / `oddech`) and `categories/?url_key=` finds only the active language's; every row carries `url_keys` ({language: key}). `proxy.ts` sends an address written with another language's key to the active one (`localized_catalog_key` in `utils/route-exists.ts`): 301 when the active language is the profile's own, 302 when the visitor chose it (a cached 301 would loop after a later switch). The menu's configured keys (`MENU_CINFGURATION.CONFIG_QUERY`) may be written in any language; `categories_query` turns them into the active one (`lib/category-keys.ts`) when the lookup finds fewer than asked.
- The header is one DOM with three layouts, switched by CSS alone (`@theme/layout/header`): phone, two rows from `md`, one row from `xl` when the server finds the list of categories short (`menu_fits_top_row`, `MENU_CINFGURATION.TOP_ROW_MAX_ITEMS`). The server decides so nothing is measured in the browser and nothing moves at hydration. Its sizes are CSS variables on `<header>` (`--header-top`, `--menu-row`, `--menu-item`), which the search results, the cart notice and the menu items read. Anchors elsewhere on the page keep clear of it with `md:scroll-mt-32`.
- The desktop megamenu (`@theme/layout/megamenu`) opens on hover. Three settings work against Radix defaults, so keep them together: a mouse click on a trigger is blocked because Radix would toggle shut what hover has just opened (touch and keyboard have no hover, their click stays); `skipDelayDuration={0}` stops a pointer crossing a neighbouring trigger from switching the panel; `delayDuration` stays under Radix's fixed 150 ms close timer, or the panel blinks shut between two triggers. A panel takes its whole subtree from one `parent_url_key` response, loaded from the moment the pointer enters the trigger. The way to a collective category is a row, not a special case: `NORM_CATEGORY_BRANCH` puts the parent first among its own children, and the panel and the hamburger render it like the others. Panels mount only when open, so the header's server HTML has no category links; crawlers get the categories from the sitemap.
- A Radix `Select` with a bare `<SelectValue />` is empty in the server HTML: the label is read from the items, which exist only in the browser. Where its width moves other controls (the header's locale switch), give the label as children. A control that moves at hydration loses clicks: the press lands on it, the release on its neighbour. `tests/e2e/header.spec.ts` guards the header's positions. The desktop header's switch shows icons instead of labels; the value stays in the trigger for screen readers.
- The profile comes from the path's country (none: `default`), never from the IP; `lg` / `cr` / `ch` from the cookies only when that profile offers them (`utils/cookies-setter.helper.ts`). Only a first visit of `/` is sent to the visitor's country (302). One address per page: `default` has no prefix (`/catalog/x`); `/default/...` gets 301 to it, and links, canonical and the sitemap build addresses with `profile_path()` (`lib/profile-path.ts`).
- hreflang (`lib/seo/alternates.ts`): every page names its address in each profile, in that profile's own language (`en` for `default`, `pl-PL` for `pl`; `x-default` = `default`). A profile is listed only when the page exists there in its language: a product or category by `url_keys[language]` (a product's only come with `include=full`; without a key the API answers with another language's), a CMS page or a blog post by a document in that language. A language picked in the switch has no address, so it is never an alternate. The sitemap lists every profile with the same alternates; `tests/e2e/crawlers.spec.ts` checks that both agree.
