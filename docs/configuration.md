# Configuration

The storefront reads its configuration from `_CONFIG/`, imported directly by the code (JSON and CSS) or read at
runtime (the optional message overrides).

## Config System

`_CONFIG/` is gitignored. `_CONFIG.example/` is the committed template.

```bash
cp -r _CONFIG.example _CONFIG
# app.config.json       → API_BASE_URL (backend URL), site name and URL, COLOR_SCHEME, BRAND
# channels.config.json  → CHANNEL_LABEL and API_CHECKOUT_KEY per channel (optional API_CONTACT_FORMS_KEY, API_NEWSLETTER_KEY, API_AGREEMENTS_KEY, API_STOCK_ALERTS_KEY)
# countries.config.json → country → languages/currencies/channels mapping
# brand/                → identity assets (favicon, optional logo), named in app.config.json BRAND
# theme.css             → the shop's values of the theme variables of app/globals.css, after the theme's tokens.css (empty = the theme's look)
# fonts.ts              → typefaces of the shop, loaded through next/font (template: Inter and Lexend Deca)
# messages.config.json  → optional: overrides of single interface messages per language
```

Import configs directly: `import countries from "@/_CONFIG/countries.config.json"`. Config is type-checked at build
time, so `_CONFIG/` must exist before `pnpm dev` / `pnpm build`.

The template ships two example channels (`default-europe`, `default-local`), not the ones of the demo shop the tests run on (`sloik-pl`, see [testing](testing.md)); replace
`API_CHECKOUT_KEY` with the key issued by your backend for each channel.

## Config Variables

| File | Key | Purpose |
|------|-----|---------|
| `app.config.json` | `API_BASE_URL` | Backend URL (template `http://localhost:8000`; the zeno local stack serves `:8100`) |
| `app.config.json` | `DEBUG_MODE` | Request/response logging of `_LOGGER` and DEBUG-only dev tools; errors and warnings are always logged |
| `app.config.json` | `COLOR_SCHEME` | `"light"` (default) or `"dark"`: which semantic colour set of `app/globals.css` applies |
| `app.config.json` | `SITE_URL` | Public URL of the shop: canonical/Open Graph URLs, Playwright `baseURL`, and the payment return URL: the success page a payment gateway (PayU, Stripe) sends the customer back to, sent as `continue_url` of `PATCH carts/{id}/payment/`. Only an `https` URL is sent; on `http` (local dev) the gateway falls back to its own default. The backend checks the return URL against its payment redirect settings (`PAYMENT_REDIRECT_ALLOWED_HOSTS` must hold the shop's host, platform 4.2 upgrade notes) and answers a refused one with 400, which stops the payment step |
| `app.config.json` | `SITE_NAME` | Shop name: header wordmark (when no logo), page titles, Open Graph |
| `app.config.json` | `CLIENT_IP_HEADER` | Optional name of the request header in which the hosting edge passes the visitor's address to the shop, e.g. `"cf-connecting-ip"` (Cloudflare) or `"x-real-ip"`; a list (`x-forwarded-for`) gives its last entry, the address the closest proxy saw. The login goes from the shop's server to accounts (`app/session/login`), so without it the backend's per-address limits (accounts 6.0.2: 30 logins a minute; access: 100 failed logins in 15 minutes) count every visitor as the shop's server and lock everybody out at once. With it the shop sends the visitor's address as `X-Client-IP`; the backend reads it only from the addresses listed in its `CLIENT_IP_TRUSTED_PROXIES` (the shop's server; `CLIENT_IP_FORWARDED_HEADER` keeps its default `HTTP_X_CLIENT_IP`); `entirius-django-access` reads it from 1.1.1 on, 1.1.0 still counts its failed logins per server address. Name only a header the edge always sets itself: a header the visitor can send would let them pick their own counter. `null` (default) = nothing is sent |
| `app.config.json` | `BRAND.LOGO` / `BRAND.LOGO_ALT` / `BRAND.FAVICON` | File names in `_CONFIG/brand/`, served by `app/brand/[file]` (only the listed names). `LOGO: null` shows the wordmark |
| `app.config.json` | `BRAND.ICON_192` / `BRAND.ICON_512` / `BRAND.ICON_MASKABLE` | Optional PNG app icons in `_CONFIG/brand/`. Any of them switches on `/manifest.webmanifest` (linked from every page); `ICON_192` is also the Apple touch icon (and the page icon when `FAVICON` is unset). `null` = no manifest |
| `app.config.json` | `BRAND.OG_IMAGE` | Optional file in `_CONFIG/brand/`: default Open Graph / Twitter image of pages without a picture of their own (product, category, CMS). `null` = the image generated from `SITE_NAME` (`/og-image.png`); `BRAND.LOGO` also goes into the home page's JSON-LD `Organization` (more in `JSON_LD`) |
| `app.config.json` | `BRAND.THEME_COLOR` / `BRAND.BACKGROUND_COLOR` / `BRAND.SHORT_NAME` | Optional: browser `theme-color` and manifest `theme_color`; manifest `background_color` (default: omitted); manifest `short_name` (default `SITE_NAME`) |
| `app.config.json` | `JSON_LD.WEBSITE` / `JSON_LD.ALTERNATE_NAMES` / `JSON_LD.SAME_AS` | Optional, all off by default; without the key the home page's JSON-LD stays as it is. `WEBSITE: true` adds a schema.org `WebSite` node (`name` = `SITE_NAME`, `url` = `SITE_URL/`) to the home page of every country profile, which tells search engines the name of the site. `ALTERNATE_NAMES` (list of strings) adds `alternateName` to `WebSite` and to `Organization`; an empty entry, `SITE_NAME` and a duplicate are dropped. `SAME_AS` (list of `https` URLs, e.g. the shop's social profiles) adds `sameAs` to `Organization`; an entry that is not an absolute `https` URL is dropped. No search action is emitted |
| `app.config.json` | `CSP` | Optional extra sources of the Content-Security-Policy per directive, e.g. `{ "script-src": ["https://www.googletagmanager.com"], "connect-src": ["https://www.google-analytics.com"], "frame-src": ["https://secure.payu.com"] }`: a deployment's analytics, payment widget or CDN. The shop's own sources (self, the API origin, the nonce) are always there (`lib/csp.ts`). The video section needs `"frame-src": ["https://www.youtube-nocookie.com"]` here; without it the browser blocks the player after the click |
| `app.config.json` | `DELIVERY_POINTS` | The pickup point picker of the shipping step, for a method of type `inpost` or `pickup_point`. `GOOGLE_MAPS_API_KEY` (a browser key of the Maps JavaScript API with Geocoding, restricted to the shop's domains) and `GOOGLE_MAPS_MAP_ID` (Advanced Markers need one) add a map beside the list; with either empty the picker works without a map, and the CSP gets Google's sources only when both are set. `TYPES_BY_METHOD` names the point types of a method by its code (`{ "pickup-point": ["showroom", "retail_store"] }`); unnamed, `inpost` takes InPost lockers and `pickup_point` every type (`lib/delivery-points/point-types.ts`). The map has not been run against the live API yet: check it when you first set a key |
| `app.config.json` | `CHECKOUT.TERMS_ROUTE` / `CHECKOUT.PRIVACY_ROUTE` | Optional CMS routes (e.g. `"terms"`) of the terms and privacy pages, used only when the agreement definitions of `django_agreements` name none: their `content_route` is the route of every legal link (see [architecture](architecture.md#agreements-at-checkout)). `null` = the page name without a link |
| `app.config.json` | `CONTACT_FORMS.NOTIFY_ATTRIBUTES` | Optional list of attribute idxs (e.g. `["brand", "series"]`). Their values on a sold-out product go into its "tell me when a similar product arrives" request, keyed by idx. Empty (default) = the request carries SKU, name and category only |
| `app.config.json` | `PRODUCT.RELATED` | Optional list of rules for the "similar products in stock" section of the product page. A rule is attribute idxs and/or `category` joined with `+` (all must match), e.g. `["series+category", "category"]`; rules are tried in order and each fills up what the previous left (8 tiles at most). A rule naming an attribute the product lacks is skipped. The product's value of an attribute is its first value; its category is the one with the deepest path. Default `["category"]`; `[]` = no section |
| `app.config.json` | `PRODUCT.KEY_FACTS` | Optional list of up to three attributes printed as one line under the price: an idx or `{ "idx": "height", "label": "H" }`. A number prints as `<label> <value> <unit>` (the label defaults to the attribute name without its "(unit)"), any other value as the value alone. Default none |
| `app.config.json` | `PRODUCT.STORY_ATTRIBUTES` | Optional list of attribute idxs shown as their own section after the specification instead of a specification row. A TEXT attribute whose value is HTML is always shown that way; this list adds attributes with plain long text. Default none |
| `app.config.json` | `SEO.PRODUCT_META` / `SEO.PRODUCT_JSONLD` / `SEO.CATALOG_META` / `SEO.CATALOG_JSONLD` | Where the product and category head and JSON-LD read their fields: tuples `[outKey, source, transform?]`. `source` is a dot-path into the raw API object (`"brands.0.name"`) or a fallback list of them; `transform` is a name or a list of names from `lib/seo/transforms.ts` (`strip_html`, `truncate:160`, `media_urls`, `take:1`, `absolute_url`, `availability`, `upper`), run on each candidate, the first non-empty result wins. The out keys are those `lib/seo/build.ts` reads (`title`, `description`, `images` / `image`, `noindex` / `nofollow`, `canonical`, `availability`, ...). `canonical` is a canonical set in the CMS: an absolute `http(s)://` URL, or a root path `/...` on `SITE_URL`; any other value is ignored and the page names itself. A root path is not prefixed with the profile: a page of the `en` profile needs `/en/...` written in full. Scheme and host case, a trailing slash and a fragment do not make another address; a query does. When it names another address, the page drops its hreflang and the category or product leaves the sitemap (its other language versions keep it as an alternate); category pages 2+ keep their own `?page=N` canonical. The sitemap reads `noindex` and `canonical` through these mappings too: without an entry neither the page nor the sitemap uses the field |
| `app.config.json` | `MENU_CINFGURATION.TYPES` | The menu on a phone and on a wide screen, `[mobile, desktop]`: `"hamburger"` or `"megamenu"` each (template `["hamburger", "megamenu"]`); anything else is the hamburger |
| `app.config.json` | `MENU_CINFGURATION.CONFIG_QUERY` | The query of the menu's top level, sent to the categories endpoint as it is: `url_key` (a category or a list of them, in the order of the list), `parent_url_key`, `depth`, `language`. Empty = every top-level category. The template's `url_key: ["chairs", "sofas"]` are categories of the demo data: a shop sets its own. Keys written in one language are looked up again in the visitor's language |
| `app.config.json` | `MENU_CINFGURATION.TOP_ROW_MAX_ITEMS` | How many categories of a desktop megamenu may share the header's top row with the centred logo, from 1280 px up. With more of them, or with very long names, the whole menu takes its own row under it. Default `3`; `0`: always its own row |
| `app.config.json` | `CATALOG.SORT_IN_STOCK_FIRST` | When `true`, a sort chosen by the shopper is sent as `s_on_stock=desc` first, so in-stock products stay ahead of sold-out ones. Default `false`: the API order is kept |
| `channels.config.json` | `{channel}.CHANNEL_LABEL` | Channel display name |
| `channels.config.json` | `{channel}.API_CHECKOUT_KEY` | Checkout API key per channel (`x-api-key`) |
| `channels.config.json` | `{channel}.API_CONTACT_FORMS_KEY` | Optional contact-forms API key per channel (`X-API-KEY`, scope `contact_form`). `proxy.ts` sends it as the `cf_key` cookie. Without it no contact form is offered |
| `channels.config.json` | `{channel}.API_NEWSLETTER_KEY` | Optional newsletter key per channel (`X-API-KEY` of `agreements/v2/{channel}/newsletter/subscribe/`, a token with the scope `agreements.subscribe`). `proxy.ts` sends it as the `nl_key` cookie. Without it the footer has no newsletter form and the register form no opt-in |
| `channels.config.json` | `{channel}.API_STOCK_ALERTS_KEY` | Optional back-in-stock alerts key per channel (`X-API-KEY` of `stock-alerts/v2/{channel}/subscriptions/`, a token with the scope `stock_alerts.subscribe`). `proxy.ts` sends it as the `sa_key` cookie. Without it a sold-out size stays disabled and the product page offers no "Tell me when it is back" form |
| `channels.config.json` | `{channel}.API_AGREEMENTS_KEY` | Optional agreements key per channel (`X-API-KEY` of `agreements/v2/{channel}/orders/{order_id}/agreements/`, today a token with the same scope `agreements.subscribe`, set apart so a deployment can use its own). `proxy.ts` sends it as the `ag_key` cookie. Also the key of `agreements/v2/{channel}/consents/`, which records the agreements ticked at registration. Without it a guest order goes through but the agreements accepted at checkout are not recorded with it (a signed-in customer's JWT still records them), and a new account's agreements are not recorded either |
| `countries.config.json` | `{country}.default_language` | Default language for country (the `lg` cookie: interface language and the API `language`) |
| `countries.config.json` | `{country}.default_currency` | Default currency for country |
| `countries.config.json` | `{country}.default_channel` | Default channel for country |

## Typefaces (`fonts.ts`)

`_CONFIG/fonts.ts` declares the shop's typefaces with `next/font` and exports `FONT_CLASSES`, the class names
`app/layout.tsx` puts on `<body>`. Only the fonts declared there are built, self-hosted and preloaded; each gets a
metric-matched fallback face, so the text does not jump when the font arrives. The template loads Inter (text) and
Lexend Deca (headings, prices, wordmark).

A client typeface replaces them. Put the font file (`.woff2`) in `_CONFIG/assets/fonts/` and declare it under
`--font-family-sans`; the text and the headings take it:

```ts
import localFont from "next/font/local";

const sans = localFont({
  src: "./assets/fonts/my-font.woff2",
  variable: "--font-family-sans",
  weight: "100 900",
  fallback: ["sans-serif"],
});

export const FONT_CLASSES = sans.variable;
```

A second face for headings, prices and the wordmark is a second `localFont` call with
`variable: "--font-family-brand"`, its `.variable` added to `FONT_CLASSES`. `next/font` takes literal options only,
which is why this is a file and not a key of `app.config.json`. `fonts.ts` is the supported way: a font declared
with `@font-face` in `theme.css` still works, but it is not preloaded, and the template's `fonts.ts` keeps
downloading Inter and Lexend Deca next to it.

The file is required, like `theme.css`. A `_CONFIG/` copied before the file existed gets it with
`cp _CONFIG.example/fonts.ts _CONFIG/` (the default look); without it the build stops on the missing
`@/_CONFIG/fonts` module. A file that does not export `FONT_CLASSES` stops `tsc` and the build as well.

## Client theme (`theme.css`)

Loaded in `app/layout.tsx` right after `app/globals.css`, so it overrides the values of the theme variables
(`--primary`, `--control-radius`, …) without touching components. `--control-radius` is the corner of every control
of one height (buttons, inputs, select, input group, quantity stepper; default 8px, `0` = square); `--chip-radius` the corner
of outlined round icon buttons (wishlist, gallery and carousel arrows) and text chips (sort, subcategories; default
`9999px`, a pill). Also overridable: `--spacing-touch` (minimum touch target) and `--swatch-cross` (the stroke over an unavailable colour
swatch). Migration: text buttons used to be pills (`rounded-full`); they now take `--control-radius` (8px). A theme that
wants pill buttons sets `--control-radius: 9999px`, which rounds the inputs, select and stepper the same way. Section containers (`surface`, `surface-sm`, `surface-divided`) read `--surface-bg`, `--surface-radius`,
`--surface-padding` / `--surface-padding-lg` / `--surface-padding-sm` and `--surface-divider`; a flat theme sets the
background to `transparent`, paddings and radius to `0` and the divider to `var(--border)`, and the content lines up
with the breadcrumbs. `surface-outline` keeps its border, the brand radius (`rounded-lg`) and `--surface-outline-padding`; `--surface-backdrop` is the
category header's gradient (`none` turns it off). Other panel and card
corners come from `--brand-radius-*`, and `--radius` only reaches the cookie banner's dialog. Fonts belong in `fonts.ts` (above): an `@font-face` in the theme is not preloaded. The dark set sits under `html.dark`, which a `:root`
rule in the theme cannot beat. `--leading` is the colour of CMS dyes (`bg-leading`, `text-leading`); white text
sits on it. `--product-image-ratio` (width / height, default `1 / 1`) shapes every product photo: listing, PDP gallery,
cart, checkout, search, wishlist. Layout slot wrappers carry `data-layout-slot="<slot>"` for theme rules, and every CMS section and tile
sits in a `display: contents` wrapper with `data-cms-type="<core_type>"`. The product page root carries `data-product-page`,
the category header `data-catalog-header`; product tiles and search rows carry `data-product-tile` and
`data-stock="in|out"`, and an out-of-stock tile's label `data-sold-out-label`.

### Theme hooks and layout variables

Besides the hooks above, theme rules can select these attributes (`[data-header-bar]`) instead of the DOM structure or Tailwind classes.

| Hook | Element |
|---|---|
| `data-header-bar` | Header row inside `<header>`: logo, navigation, buttons (a grid from `md`) |
| `data-header-logo` | Logo link |
| `data-header-nav` | Desktop navigation: the megamenu inside `data-header-bar`, or the hamburger menu button inside `data-header-start` |
| `data-header-actions` | Wrapper of both button groups; `display: contents` from `md`, a flex row from `xl` when the menu shares the top row |
| `data-header-start` | Menu, search and language buttons |
| `data-header-end` | Wishlist, account and cart buttons |
| `data-locale-switch` | Language switch |
| `data-footer-columns` | Footer grid: brand, newsletter, link columns |
| `data-footer-bottom` | Footer bottom bar: the copyright line, the legal page links, "Cookie settings" |
| `data-cms-document` | Container of a CMS page's sections |
| `data-section-header` | `<header>` of a CMS section: title, description, buttons |
| `data-section-intro` | Title and description inside the section header |
| `data-cms-buttons` | Wrapper of CMS buttons (section header, hero, accordion, tiles) |
| `data-hero-card` | Hero tile card |
| `data-hero-content` | Hero tile text column |
| `data-hero-media` | Hero tile image |
| `data-rich-text` | Rich text from the editor |
| `data-product-tile-body` | Product tile name and description; in the compact tile the name, price and action |
| `data-product-tile-description` | Product tile description |
| `data-product-tile-footer` | Product tile price and quick-add button (not in the compact tile) |
| `data-quick-add` | Quick-add button |
| `data-single-piece` | Product tile of a single-piece product |
| `data-product-grid` | Grid of product tiles: CMS product section in grid layout (not the slider), category listing, related products (tiles in wrapper `div`s) |
| `data-related-products` | Related products section on the product page |
| `data-gallery-thumb` | Product gallery thumbnail |
| `data-catalog-list` | Category listing column beside the filters |
| `data-filters-panel` | Filters sidebar (from `lg`) |
| `data-filters-trigger` | Button that opens the filters sheet (below `lg`) |
| `data-filters-heading` | Filters title in the sidebar and in the sheet |
| `data-filters-header` | Row with the filters title and the clear-all button, in the sidebar and in the sheet |
| `data-expandable` | Expandable category description |
| `data-order-totals` | Order summary in the cart and checkout |
| `data-cms-variant="<n>"` | CMS section or tile wrapper (the one with `data-cms-type`), when the published element has a `variant` |

`data-cms-variant` names the look option of an element:
`[data-cms-type="section-text"][data-cms-variant="2"] > section`. The editor offers it on sections ("variant 1-4"); its
tiles have no such option. Without a `variant` the wrapper has no attribute, but the editor cannot clear a variant once
set, so a theme gives variant 1 the default look and styles 2-4. Core does not style variants of the editor's section
types; `section-type-a` (variants 1-4) and `tile-type-a` (1-3), which the editor does not offer, style their own
`variant` (default 1).

| Variable | Purpose | Default |
|---|---|---|
| `--page-max-width` | Max width of the header, main content, footer, megamenu and the `before-footer` slot | `var(--container-7xl)` (80rem) |
| `--catalog-columns` | Category listing columns from `md`; phones always show 2 | `3` |

```css
:root { --page-max-width: 90rem; }
@media (min-width: 64rem) { :root { --catalog-columns: 4; } }
```

`section-video` reads the editor's `video_field`, the raw YouTube link (`watch?v=`, `youtu.be/`, `/embed/`,
`/shorts/`, `/live/`, `m.youtube.com`, with or without `https://`; other parameters such as `t` are ignored; playlists
are not supported). The shop takes the 11-character ID from it; a link that is not YouTube, or an empty field, renders
nothing. The section shows a cover with a play button and loads nothing from YouTube or Google before
the click. The cover is the picture the editor uploaded on the section (`images_set`, from the backend's media); without
one it is the video's thumbnail, which the shop serves itself at `/video-cover/<id>.jpg` (its server fetches
`i.ytimg.com`, so no `img-src` entry is needed), and when YouTube has none, a dark box; the `youtube-nocookie.com` iframe loads only after the click, Enter or Space. The default CSP does not allow
that host: a shop that uses this section adds `https://www.youtube-nocookie.com` to `CSP.frame-src` of
`app.config.json`. Without it the browser blocks the frame after the click and the visitor sees an empty player. Texts: `cms.video_play`, `cms.video_title`.

## Message overrides (`messages.config.json`)

Optional, read at runtime (not imported — no file, no overrides): `{ "pl": { "cart.view": "Pokaż koszyk" } }`.
Keys are the ones of `packages/sdk/src/i18n/messages/en.ts`; see [patterns](patterns.md#translations-and-prices).

`checkout.transfer_next` is empty by default. A shop that takes offline bank transfers sets it per language
(for example the time limit for the payment): the line then shows on the review step and on the success page for
the transfer payment method, next to a button that copies the payment details (the method's description from the
backend, the amount and the order number). The description itself comes from the payment method in the backend.

## Cookie banner

No config: when the backend has a published banner for the channel (django-agreements 2.2.0 or newer), the
storefront shows it with every text from the backend; otherwise nothing is loaded. See
[architecture](architecture.md#cookie-consent).
