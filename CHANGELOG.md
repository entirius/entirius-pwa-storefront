# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.3.0] - 2026-12-18

### Added

- Optional `JSON_LD` key in `app.config.json`: `WEBSITE: true` adds a schema.org `WebSite` node to the home page of every
  country profile; `ALTERNATE_NAMES` adds `alternateName` to it and to the `Organization`; `SAME_AS` adds `sameAs` to the
  `Organization`. Without the key the home page's JSON-LD does not change.

### Fixed

- A link in rich text (CMS content, a category's or a product's description) opens a page of the shop like a CMS
  button: without a page load, under the visitor's country profile (`/shipping` on `/pl/terms` led to the default
  profile), with the editor's `/p/…` and `/c/…` read as routes, and without the `target` and `nofollow` the CMS
  editor puts on every link. Links to other sites stay as written. A theme keeps this as long as it renders backend
  HTML through the SDK's `RichText` (`data-rich-text`).
- The links in the agreements' wording (the register form, checkout's review step) open the document of the visitor's
  country profile (`/pl/privacy` instead of `/privacy`), still in a new tab.
- A page of the blog's list or of an author past the last one (`/blog?page=5`), or a `?page=` that is no page number,
  answers 404 like a category's, not 200 with "Page not found" and `noindex`.

## [0.2.0] - 2026-12-12

Upgrade from 0.1.0, for a shop or a theme that changed the parts named here:

- A theme with its own product card links to `href` of `ProductCardState`; a card that builds `/product/<url_key>`
  itself keeps opening `/product/null` for a variant without its own address.
- A theme that builds a `WishlistItem` or a `QuickAddItem` itself adds `parent` (`{ sku, url_key }` or `null`), the
  latter also `product_type` and `description`: both types require them now.
- Carts and wishlists saved in a browser by 0.1.0 are not rewritten: a variant saved from its tile keeps its old link
  until the customer removes it.
- The SEO fields of products and categories need new entries in `app.config.json` (under Added).
- The sitemap lists more than 100 products only with entirius-django-matrix 5.2.1 or later.

### Added

- `useListingPage().pagination.href(page)` in the SDK (`/catalog/listing`): the address of a page, the current one's
  other parameters kept and `page` left out for the first. The default theme's pagination links to it, and the core's
  `go()` pushes the same address, so a click to page 1 no longer leaves `?page=1` behind. A theme that ejected
  `catalog/pagination` keeps its `href="#"` links until it uses `href`.
- The SEO fields of the CMS reach the page head and the sitemap. CMS pages: `og_title`, `og_description`, `og_image`,
  a Twitter card, and robots from the Index / Follow switches (only "No-index" and "No-follow" hide). Categories and
  products: a canonical set in the CMS, `og_image_url` as a product's share image, `noindex` on products too (categories
  had it). A page whose canonical is elsewhere drops its hreflang. The sitemap leaves out what is `noindex` or has its
  canonical elsewhere. Upgrade: a shop adds these entries to `SEO` in its `app.config.json`, otherwise products and
  categories stay as they were: `PRODUCT_META` `["image", "og_image_url", "absolute_url"]`, `["noindex", "noindex"]`,
  `["canonical", "canonical_url"]`; `CATALOG_META` `["canonical", "canonical_url"]`. They need entirius-django-matrix
  5.2.0. The switches of CMS pages work without configuration: before the upgrade, check which pages are set to No-index.

### Changed

- A route policy's `[header, access_key]` pair sends its value as it is again, for any header: 0.1.0 turned every
  `Authorization` pair into `Bearer <value>`, so no route could send another kind of `Authorization`. The customer's
  `Bearer <token>` comes from the route's `refresh_on`, which every route asking for the token has (a unit test keeps
  it so). A pair whose value is empty sends no header, whatever the header.
- The cart and the wishlist keep one shape in localStorage, `StoredProduct` in the SDK (`/product`): `sku` (the target:
  the chosen variant, or the product itself), `url_key`, `parent` (the configurable of a variant, `{ sku, url_key }`,
  or null), `name`, `price`, `media`, `product_type`, `description`; a cart line adds `quantity`. `WishlistItem` is that
  type and `QuickAddItem` is it with a price. `ProductCardData` gets `parent` (from the list rows' `parent_sku` and
  `parent_url_key`) in place of the unreleased `parent_url_key`. Values stay as the API sends them: a key the backend
  left out is not repaired.
- A variant opens its parent's page with itself chosen wherever it is shown, also where it has a page of its own: its
  tile in a list, its search row, its cart line and its wishlist entry (`product_href`, `lib/stored-product.ts`).
  Before, a variant tile opened the variant's own page, its quick add and its wishlist entry linked by the variant's
  own url key, and the product page's cart line of a chosen variant opened the parent without it.
- Security updates of dependencies: DOMPurify 3.5.1 (through `isomorphic-dompurify` 4.10), and cross-spawn 7.1.2 and
  minimatch 11.0.12, which only the build uses.

### Fixed

- zod no longer raises a Content Security Policy issue on the product page, checkout and the login and register
  modals (Lighthouse Best Practices `inspector-issues`): it no longer probes `new Function("")` while building schemas
  (`utils/validation/zod.ts` turns on `jitless`). Core code imports `z` from `@/utils/validation/zod`; lint rejects a
  direct `zod` import.
- Category pages 2+ name themselves in canonical and `og:url` (`?page=N`); hreflang only on page 1, as on the blog.
- A category page past the last one answers 404 (proxy.ts asks the products query for that page's first item; cached
  60 s, an API error lets the request through), also with filters and a custom `limit`.
- The pagination renders real links with `rel="prev"` / `rel="next"` instead of `href="#"`, so crawlers follow them;
  search results too. Home and CMS pages get `og:url`.
- A variant's product tile in a list (search, category) linked to `/product/null`. It now opens the parent product with
  the variant chosen. `ProductCardState` has a new `href`, which the default card and the example themes use: a theme
  with its own card should link to it instead of building `/product/<url_key>`.
- proxy.ts writes the channel's keys (`ch_key`, `cf_key`, `nl_key`, `ag_key`, `sa_key`) like `ch`: only where the
  request holds another value. Since 0.1.0 `ch` was written only on a change but the keys on every response, so a
  response of the previous channel could leave the new channel with the old keys.
- The desktop megamenu panel no longer shows its own scrollbar when the system draws classic ones: the panel was 1 px
  shorter inside than its content (its bottom border took the pixel). A menu taller than the screen still scrolls
  inside the panel.

## [0.1.0] - 2026-11-29

### Changed

- The E2E specs run against the demo shop of zeno's test package (Słoik Chwil, channel `sloik-pl`, the `default` and
  `pl` profiles) instead of the Emporium dataset: every value of the dataset is in `tests/e2e/support/dataset.ts`,
  and what the new dataset cannot show is skipped there with its reason (docs/testing.md). The unit tests and CI are
  unchanged, except that the mock product and category texts of the published `@entirius/sdk/mocks` export (and so
  `entirius check`) changed: chairs and sofas became toys and games.
- The page shell is the theme's: header, footer, megamenu, mobile menu, search, account, cart link, wishlist sheet,
  locale switch, notices and breadcrumbs moved from `app/_components/layout/` to `@theme/layout/*` (breadcrumbs:
  `@theme/components/page-breadcrumbs`). The core works the layout out in `lib/layout/` (`LayoutRuntime`, `useLayout()`,
  `Storefront` hooks), the search query is `lib/search/`, the account forms are `components/*-form.client.tsx`, the
  cart's price and discount code `app/_components/order/`. The shop looks and works as before.
- The product page is a theme template: `@theme/product/product-page` arranges named parts (`gallery`, `header`,
  `price`, `stock-status`, `variant-picker`, `buy-box`, `description`, `specs`, `stories`, `related`,
  `sticky-buy-bar`), each reading the page from `useProductPage()`; the core works the page out in
  `ProductPageRuntime`. The product card (`@theme/components/product-card`), price, badges, quick add, wishlist
  button and thumb moved into the theme, `MediaImage` / `SanitizeHTML` into the SDK as `Media` / `RichText`. The
  shop looks and works as before. `pnpm test:e2e:theme` checks a theme's override (`tests/theme-example/`).
- The category listing and the search results are a theme template: `@theme/catalog/listing-page` arranges named
  parts (`listing-header`, `filters`, `sort-options`, `filter-range`, `filter-options`, `filters-sheet`,
  `pagination`, `product-grid`, `listing-empty`), each reading the list from `useListingPage()` and the filter
  panel's hooks; the core works the list out in `ListingPageRuntime` (query, filters in the URL, pages). The shop
  looks and works as before.
- The cart page is a theme template: `@theme/cart/cart-page` arranges `cart-line`, `cart-summary` and `cart-bar`,
  reading the cart from `useCartPage()` (`CartPageRuntime` in the core). The page header, the order steps, the unit
  price and the summary card moved to `@theme/order/*` and serve checkout too; checkout works as before.
- A shop's image is two-stage: built on `storefront-builder`, run on the new `storefront-runtime` image with Next's
  standalone server (`storefront build` puts it in `/app/out`), about 450 MB instead of 1.5 GB. The builder and dev
  images install production dependencies only (1.17 GB from 1.31 GB): what `next build` needs (Tailwind, TypeScript,
  the type packages, shadcn's stylesheet) moved from `devDependencies` to `dependencies`. Upgrade: a shop's
  `Dockerfile` gets the second stage (`FROM storefront-runtime:<version>`, `COPY --from=build /app/out /app`); a
  single-stage one still runs, as large as before.
- Dependencies at their current versions: React 19.3.1, TanStack Query 5.108, Radix 1.8, Zustand 5.1, React Hook Form
  7.92 with `@hookform/resolvers` 7 (the form schemas no longer need a cast), DOMPurify 3.4.18 through
  `isomorphic-dompurify` 4.8 (it escapes `<` and `>` inside attribute values), ESLint 10, Vitest 5.1, Playwright 1.65;
  `minimatch` is held at a patched version (GHSA-g3hv-75wg-m249, through `shadcn`). The images and CI run Node 24
  (the core's `engines`: `>=24`); the workflow actions are at their current major versions. TypeScript stays at 6:
  `typescript-eslint` does not support 7 yet.
- One pnpm for the core: `packageManager` in `package.json` (pnpm 12.21, also pinned in the lockfile) is the version CI,
  the images and the core's developers run; CI and the images ran pnpm 10 before. Theme authors keep any pnpm from 10.
- A release of the theme platform is a GitHub release of a `v<version>` tag: `.github/workflows/publish.yml` checks the
  tag against the four packages, publishes them to npm through trusted publishing (with the `LICENSE`, under `next`
  for a prerelease) and pushes the core images for `linux/amd64` and `linux/arm64` to ghcr.io ([releasing](docs/releasing.md)).
  `entirius check` on a theme that overrides nothing yet no longer fails on TypeScript finding no input.
- Guides for a theme author and a shop builder outside the team: [building a theme](docs/themes/guide.md),
  [building a shop](docs/themes/shop.md) and [the theme contract](docs/themes/contract.md), linked from the READMEs
  of the four packages. Fixed on the way: `pnpm create @entirius/theme <name>` without `--registry` lost the folder
  name; `entirius check` could not reach the default theme's libraries under pnpm's strict layout (a new theme also
  hoists them, `publicHoistPattern`); `entirius dev` without a terminal and without its flags now writes nothing and
  names the flags; `storefront build` says when it cannot fetch the theme (its registry's `.npmrc`, a build secret).
- The last views of the core are the theme's: the similar products on the product page
  (`@theme/product/related-products`, a server part), the cookie banner's look (`@theme/cookie-consent.css`) and the
  gifts in the cart and checkout (`@theme/cart/gift-line`, `gift-picker`, `@theme/checkout/summary-gift-line`, from
  models; the cart's `blocks.gift_lines` / `blocks.gift_picker` are now `gift_lines` / `gift_picker`, checkout's
  `blocks.gift_lines` is `gift_lines`). The shop looks and works as before.
- `entirius check` renders the theme: every page template and every part the core draws with props, on the SDK's
  mocks (`@entirius/storefront-sdk/mocks`, the list in `@theme/lib/check`), with the theme's files in place and
  outside Next; a failing part is named with its file and line. The page shell (`@theme/layout/page-shell`, with the
  layout slots), the 404 page (`@theme/layout/not-found-page`, `not-found-search`), a CMS page's frame
  (`@theme/cms/cms-page`) and the cart's problems (`@theme/order/cart-alerts`, from a model; the cart's
  `blocks.alerts` is now `alerts`) are theme parts.
- The forms are theme views with their logic in the core: `@theme/forms/<name>` (login, register, forgot and reset
  password, profile, change password, address sheet, newsletter, enquiry, notify about a similar product, back in
  stock, discount code) draws the fields and the layout from a model in props typed in the SDK (`/forms`); the core
  validates, sends and keeps the state. `TokenLinks` moved into the SDK (`/components/token-links`); the SDK now
  peers on `react-hook-form` for the form types. The shop looks and works as before.
- Checkout's summary and the page after the order are theme parts (`@theme/checkout/checkout-summary`,
  `summary-line`, `success-page`, `order-receipt`), and the order totals (`@theme/order/order-totals`) serve the cart
  and checkout from a model (`order_totals()`); the steps, forms, delivery, payment and the order button stay in the
  core. Breaking for themes: the cart's `blocks.totals` is now `totals` (`OrderTotalsModel`). The shop looks and
  works as before.
- The account is a theme template: `@theme/account/account-layout` and `account-menu`, `overview-page`, `orders-page`,
  `order-page` and `addresses-page` with their parts, each reading its page from a hook of the SDK (`/account/page`)
  that a runtime in the core fills; an order's status comes as a tone the theme colours. The forms stay in the core.
  The pages of e-mail links (activation, password reset, newsletter, back in stock) draw
  `@theme/components/message-page`. The shop looks and works as before.
- CMS pages render on the server, and CMS blocks and the blog are theme parts rendered there: a block type of the
  page editor is `@theme/cms/<type>` (sections and tiles), the blog's pages `@theme/blog/blog-page`, `post-page` and
  `author-page` with their parts. The core reads what a document shows before it renders (button addresses,
  products, posts) and hands it over in props typed in the SDK (`/cms`, `/blog`); carousels and product cards stay
  browser parts inside. A CMS page loads about 28 KiB less JavaScript; the shop looks and works as before.
- `THEME` in `_CONFIG/app.config.json` is now `COLOR_SCHEME` (`"light"` or `"dark"`), so that "theme" means only the
  installed theme. Breaking: rename the key in every `_CONFIG/app.config.json`; a config with `THEME` fails the build.
- First step to themes installed on the core: a pnpm workspace with `packages/sdk` (`@entirius/storefront-sdk`:
  message catalogues, `t()`, `price()`, `useI18n`) and `packages/theme-default` (`@entirius/theme-default`: the
  shadcn/ui primitives). The core imports them as `@theme/ui/<name>`; `@theme/*` resolves to an installed theme in
  `theme/` first, then to the default theme. The shop looks and works as before. Breaking for code built on the
  template: `@/components/ui/<primitive>` → `@theme/ui/<primitive>`, `@/providers/i18n.provider` →
  `@entirius/storefront-sdk/i18n/client`, `@/lib/i18n/translate` → `@entirius/storefront-sdk/i18n`, message
  catalogues in `packages/sdk/src/i18n/messages/`.
- Header search reads the products of matrix `search/` in the shape of `products/` (matrix 5.0): the row reuses the
  catalog's product normalizer, price and thumb instead of its own mapping. Breaking: needs matrix 5.0 or later; on
  4.x the search rows show no prices and placeholder pictures.
- Typefaces moved from the root layout to `_CONFIG/fonts.ts` (`next/font`): only the faces declared there are built
  and preloaded, so a client font no longer comes with the template's Inter and Lexend Deca (208 kB) and gets a
  preload and a metric-matched fallback face. Headings without a face of their own take the text face. Breaking:
  every `_CONFIG/` needs the file; `cp _CONFIG.example/fonts.ts _CONFIG/` keeps the default look.
- A release skips a package version that is on npm already: the first version of each package goes out by hand
  ([releasing](docs/releasing.md)), and its release still pushes the images.
- Pre-releases are builds to try, for a tester or a client's staging: a GitHub pre-release from a tag
  `v<version>-beta.N` (or `-rc.N`) on `develop`, with no release commit, publishes the packages at the tag's version
  under npm's `next` and the images under that version ([releasing](docs/releasing.md)). A release (`1.2.3`) still
  needs the packages' version and a tag on `master`; the workflow refuses a release off `master`, a pre-release off
  `develop` and `master`, and a GitHub release marked the other way than its tag.
- `entirius <command> --help` (and `pnpm build --help` in a theme) prints the usage instead of running the command:
  `build --help` started a build. The theme and shop guides cover the way to a shop's image without a registry
  (`pnpm build --config <the shop's _CONFIG>`), stopping `pnpm dev` from a script, the first run's image download and
  a `--key` showing in a CI log, from a walkthrough on the public `0.1.0-alpha.9`.
- From a walkthrough of the theme and shop guides on `0.1.0-alpha.9`: the menu settings `MENU_CINFGURATION.TYPES` and
  `MENU_CINFGURATION.CONFIG_QUERY` are documented, the template's example country `uk` defaults to one of its
  languages (`en`), and the shop guide shows the whole `Dockerfile` for a private registry, the version without `^`
  and the Linux flags (`--user` when copying the configuration out, `--add-host` for a registry on the host).

### Added

- The footer's bottom bar links every published legal page of the active language (label: the page's public title,
  `useLayout().legal`) and a "Cookie settings" link that reopens the cookie preferences and stays hidden until a
  cookie banner runs. No legal pages, no links; no configuration.
- Legal pages: a contentdb `legal-page` document (terms, privacy policy: the pages django-agreements links its
  definitions to) is served at its route like a static page, when no static page holds that route; the 404 check and
  the sitemap know it too.
- A shop builds and runs without Docker: `STOREFRONT_DIR` points `storefront build` and `storefront start`
  (`docker/storefront-entrypoint.sh`) at a checkout of the core's `v<version>` tag, installed with
  `pnpm install --frozen-lockfile --prod`. Its type check (`tsconfig.build.json`) leaves out the tests and the tools'
  configs, which such a checkout cannot resolve. The build's root is the core's directory, so a checkout inside a
  shop's repository (with its own lockfile) still puts the server at `out/server.js`.
- `docker/try-themes.sh`: the theme flow before anything is public, from a checkout: a local registry, the core's
  images and the four `@entirius` packages in one command.
- A theme sets its colours and shapes in `tokens.css` (`@theme/tokens.css`, between `app/globals.css` and the shop's
  `_CONFIG/theme.css`). `pnpm create @entirius/theme <name> --example` starts from a theme with a look of its own; the
  first `entirius dev` asks for the backend, channel and checkout key; `entirius build` makes a production image of
  the shop from the theme's folder. The `@entirius` packages are `0.1.0-alpha.8`.
- A shop is a `Dockerfile` on `storefront-builder` with its `_CONFIG` and theme: `storefront build <theme package>`
  installs the theme and builds, `storefront start` serves it; the previous image is the way back. New themes publish
  only `src/` and `theme.json` and take `@entirius/*` releases at once under pnpm 11+.
- Tools for theme authors: `pnpm create @entirius/theme <name>` starts a theme folder, the `entirius` command runs
  it in the `storefront-dev` container (`dev`), lists what a theme can override, grouped by where it shows (`list`,
  from `overrides.json` of the default theme), copies a file (`eject`) and checks a theme against the SDK (`check`).
- Images of the core for themes: `docker/storefront.Dockerfile` builds `storefront-dev` (`next dev` with a mounted
  theme and configuration) and `storefront-builder` (the base of a shop's image); `docker/verdaccio/` is a local npm
  registry for the `@entirius/*` packages.
- Back-in-stock alerts: with the channel's `API_STOCK_ALERTS_KEY` a sold-out size can be selected and the product
  page offers "Tell me when it is back" (e-mail, consent, honeypot) for that SKU; a saved request stays shown as saved
  after a reload, "Notify me" in the phone buy bar scrolls to the form, and `/stock-alert/cancel?token=` cancels a
  request from the mail link. Without the key the product page is unchanged.
- CMS section `section-video`: a YouTube player that takes the video ID from the editor's link. Before the click it
  shows a neutral placeholder with a play button and makes no request to YouTube or Google; the `youtube-nocookie.com`
  iframe loads on click, Enter or Space, so the cookie banner is unchanged. The default CSP is unchanged: a shop
  that uses the section adds `https://www.youtube-nocookie.com` to `CSP.frame-src` of `app.config.json`, or the browser
  blocks the player after the click. Theme parts `@theme/cms/section-video` and `youtube-player`; props
  `CmsSectionVideoProps` in the SDK (`/cms`).
- The video section has a cover. The editor's uploaded picture (`images_set`, read like the banner's) is shown from
  the backend's media; without one the shop serves the video's YouTube thumbnail from its own origin
  (`/video-cover/<id>.jpg`: the server fetches `i.ytimg.com`, `maxresdefault` then `hqdefault`, 4 s timeout, only a
  validated 11-character ID, cached for a day in the browser and a week in a CDN). The visitor's browser still makes no
  request to a Google or YouTube host before the click, and the CSP is unchanged; a missing thumbnail leaves the dark
  placeholder. `CmsSectionVideoProps` gets an optional `cover`.

### Fixed

- A signed-in customer can choose a shipping method: the request carried the raw access token instead of
  `Bearer <token>` and, with no refresh policy, was never retried after an expired token. A route's `Authorization`
  header is always a Bearer now, and the shipping selection refreshes the token like the rest of the checkout. Guests
  still send no `Authorization` header.
- A CMS link written as a whole path (`/product/SC-ZIM-001`, `/catalog/zestawy`, `/pl/catalog/zestawy`) or a page
  whose address starts with `p` or `c` (`/contact`, `/pricing`) opens as typed instead of being cut to
  `/product/roduct`, `/catalog/atalog`. The query and fragment of a product or category link are kept (also when the
  key is replaced by the language's own), path segments after the key are dropped as before, and a country profile
  prefix typed in the CMS is not doubled. An absolute address (`https://…`, `mailto:`, `tel:`), a bare `#fragment` or
  a protocol-relative one is left as it is and gets no profile prefix, and `/pl//host` stays a path of the shop
  instead of turning into a link to another site.
- The cart follows the visitor's language: it is created in it, and a visitor who switches language, as often as they
  like, keeps the same cart (lines, discount codes, addresses, chosen methods) while its stored language is changed
  in the same write as the sync of its lines, so shipping and payment method names, cart messages and the order's
  data come in the page's language. The method lists are asked with the page's language, and a visitor without a
  language cookie sends no `language=null`. Method names in the page's language need a checkout backend with the v2
  cart-language change (a cart that reports its `language_code`, an items update that stores it, method lists that
  honour `?language=`; unreleased when this was written); with an older backend only new carts get the page language.
- A CMS button with a scheme other than `http(s):`, `mailto:` or `tel:` (`javascript:`, `data:`) is a path of the shop,
  not a link that runs.
- The cart page still says "Your gift was removed because the cart total changed" when the cart drops the gift and the
  rule is listed as not yet available (the cart then offers no pick, only the hint of how much is missing).
- Picking a gift (or applying a code) right after changing a quantity waits for the cart's own update to finish: the
  backend keeps the later of two writes to one cart, so a gift checked against the old lines was refused and the cart
  showed "Couldn't update your gift".
- Signing in again after signing out brings the saved cart back every time. The shop used to hand the browser's cart id
  back with every page and prefetch it answered, so one still on its way when the visitor signed out put the id of the
  cart that had just left the device back, and the next sign-in took the cart for the one already on the device and
  showed an empty cart. The browser alone keeps that id now, for 30 days from the cart's last update (a cart you keep using keeps it), so a
  guest's cart also survives a browser restart. A sign-in that finds the saved cart's id on the device
  adds the saved lines the device lacks instead of leaving the cart empty.
- The language, currency, country and channel the visitor chose keep their 30 days: the shop used to write them again on
  every page as a cookie that ends with the browser session, so a restart lost the choice, and a page still on its way
  while the language was switched could bring the old one back. The shop now writes one only when it decides another
  value than the browser sent (the shop's default for a missing choice, a corrected one).
- Signing in joins the guest cart and the saved cart in one order: a cart update already on its way finishes first, and
  none starts between asking for the saved cart and taking its lines over, so an update made from the cart as it was
  before the sign-in can no longer replace the joined cart. Two quick quantity changes are sent one after the other,
  each with the lines the cart has by then, instead of side by side. A cart request stuck for 15 seconds is given up, so
  it cannot hold the sign-in or the next update. A sign-in whose saved cart cannot be fetched
  leaves the guest cart, the saved cart and the lines on the device as they were.
- The header no longer moves sideways between pages on a wide screen: a page that streams in is first no taller than
  the window, so the vertical scrollbar went away and came back on every navigation and the centred header and menu
  shifted by half its width (7.5 px at 2560 px). The scrollbar's room is now always kept (`scrollbar-gutter: stable`
  on `html`), and a sheet's scroll lock no longer pads the body on top of it.
- The footer follows the visitor's language: the storefront reads the `footer` layout extender drafts of every
  language and renders the one in the active language, else the one in the shop's default language, else the newest.
  A shop can keep a footer per language; before, the newest draft showed to everybody.
- The register form offers the agreement definitions the CMS meant for registration (their summaries; mandatory ones
  required, email marketing optional with the newsletter key) instead of the two hard-coded boxes, and records the
  mandatory ones with django-agreements after the signup (`consents/`, source `registration`, the agreements key).
  The accounts `agreements` flags are still sent. Without definitions the shop's own boxes stay. The core draws the
  boxes (`AgreementFields`); a theme's `@theme/forms/register-form` places them with `{consents}` from its model and
  knows nothing of agreements.
- The review step offers only the agreements the CMS meant for the checkout (`display_contexts` of the definition):
  one with `checkout` unticked disappears from it. Without definitions the shop's own consent line stands in, as before.
- Legal pages: the `legal-page` route is in the shared cache like the static page (every view and every 404 lookup
  asked the API). A CMS page's hidden H1 is the document's `meta.title` (its `name` is the editors' label, "Terms
  (EN)"), and a text whose HTML opens its own H1 is the page's heading: no second hidden H1, no tile title printed
  above it.
- A search with no results, and an empty category, no longer show the filter panel (Sort, Price range, a disabled
  "Apply (0)") or the phone's Filters button beside "No results found.": `@theme/catalog/listing-page` draws only the
  empty message when there are no products and no filter is chosen. Under a chosen filter the panel stays, so it can be
  cleared.
- The footer no longer jumps down when a page arrives: category, search and CMS pages stream in after a loading
  spinner, and the footer was painted under that spinner (layout shift 0.27 on a category page, 0.14 on `/privacy`).
  `@theme/layout/page-shell` hides the footer and the slot above it while a whole-page `PageLoading` is shown
  (`data-page-loading`; `<PageLoading section>` for a part of a page keeps it), and the listing's client-side loading
  state is that same `PageLoading` instead of a small spinner. The cart holds the place of its item count and order
  steps while it loads, so a cart with lines does not push its list down.
- The filter panel's "Apply" button sits in a solid footer bar (panel colour, top border, full panel width) in the
  desktop column and the phone sheet, so filter rows no longer show through around it, and its disabled state is a flat
  muted colour instead of a see-through one.
- An empty cart no longer shows the order path (Cart > Address > Shipping > Payment > Review) under its heading,
  and the loading cart does not flash it: `@theme/cart/cart-page` draws the steps only for a cart with lines.
- The home page no longer scrolls sideways: a full-bleed CMS section is `100vw` wide, which counts the vertical
  scrollbar, so the page was half a scrollbar (about 8 px) wider than the window and showed a horizontal scrollbar at
  the bottom. The page frame (`@theme/layout/page-shell`) clips what sticks out sideways (`overflow-x: clip`, so the
  header stays sticky). Opening a sheet no longer moves the page either: the horizontal scrollbar going away used to
  shift it by that scrollbar's height (15 px at the bottom of a page) and reset a sideways offset.
- A product opened from the wishlist sheet closes the sheet. It used to stay open over the new page while the page
  jumped to its top behind the overlay.

