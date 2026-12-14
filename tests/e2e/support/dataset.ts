// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The one place the live specs read the test dataset from: Słoik Chwil ("Jar of Moments"), the demo shop of
// entirius-test-package-1 that zeno seeds (`package/demo/dataset.toml` holds its roles). Channels, profiles,
// languages, currencies, SKUs, url keys and the customers' data are named here and nowhere else; a spec imports
// them. A stack seeded with another dataset needs this file changed, not the specs.
//
// The storefront is built the way zeno builds it (docker/Dockerfile.pwa): the channel `sloik-pl` on two country
// profiles, `default` (no URL prefix, languages pl and en, Polish unless the `lg` cookie says otherwise, PLN
// only) and `pl` (addresses under /pl/, Polish, PLN). The specs read the storefront's English text, so the
// Playwright config sets the `lg` cookie to LANGUAGE for the `default` profile.

import app_config from "../../../_CONFIG/app.config.json";
import channels from "../../../_CONFIG/channels.config.json";

export const CHANNEL = "sloik-pl";
type ChannelKeys = {
  API_CHECKOUT_KEY: string;
  API_NEWSLETTER_KEY?: string;
  API_STOCK_ALERTS_KEY?: string;
  API_CONTACT_FORMS_KEY?: string;
};
const configured = (channels as Record<string, ChannelKeys | undefined>)[CHANNEL];
if (!configured) throw new Error(`_CONFIG/channels.config.json has no channel ${CHANNEL}: build the storefront the way zeno does (docs/testing.md)`);
export const CHANNEL_KEYS: ChannelKeys = configured;

// Country profiles of the build: `default` has no prefix in its addresses, `pl` lives under /pl/.
export const PROFILE = { default: "default", polish: "pl" } as const;
export const POLISH_PREFIX = `/${PROFILE.polish}`;

// The language the specs read (the `default` profile offers pl and en) and the other one it switches to.
export const LANGUAGE = "en";
export const OTHER_LANGUAGE = { code: "pl", label: "Polish" };
export const CURRENCY = "PLN";

// API paths of the channel.
export const API = app_config.API_BASE_URL;
export const MATRIX = `${API}/api/matrix/v2/${CHANNEL}`;
export const CHECKOUT = `${API}/api/checkout/v2/${CHANNEL}`;
export const ACCOUNTS = `${API}/api/accounts/v1/${CHANNEL}/customer`;
export const CONTACT_FORMS = `${API}/api/contact-forms/v2/${CHANNEL}`;

// A price as the storefront prints it in English: the code, a no-break space, the amount with a point.
export const money = (amount: string) => `${CURRENCY}\u00a0${amount}`;

// The mails the stack sends (subjects in the language of the request).
export const MAIL = {
  signup: "Welcome to Jar of Moments. Please confirm your address",
  newsletter: "Confirm your subscription to Letters from the Jar",
  reset: "A new password for your Jar of Moments account",
};

// The product pages, by the url key of LANGUAGE (and of the Polish profile).
export type Product = { sku: string; url_key: string; pl_url_key: string; name: string };
const product = (sku: string, url_key: string, pl_url_key: string, name: string): Product => ({
  sku,
  url_key,
  pl_url_key,
  name,
});
export const product_path = (p: Pick<Product, "url_key">) => `/product/${p.url_key}`;

export const PRODUCTS = {
  // Simple, in stock (40 pieces), the cheapest moment: `cart_probe_sku` of the package. The order specs buy it.
  simple: product("SC-CIS-002", "a-calm-breath", "spokojny-oddech", "A calm breath"),
  // Another simple, in stock (40).
  other: product("SC-CIS-003", "afternoon-with-rain-outside", "popoludnie-z-deszczem-za-oknem", "Afternoon with rain outside"),
  // Simple, stock 0, with in-stock products in its most specific category (Stars): the similar products show.
  sold_out: product("SC-POD-011", "stars-over-the-desert", "gwiazdy-nad-pustynia", "Stars over the desert"),
  // One of them, in stock.
  sold_out_similar: product("SC-LAT-007", "night-of-falling-stars", "noc-spadajacych-gwiazd", "Night of falling stars"),
  // Simple, stock 0, the only one in its category that is out: `oos_sku` of the package (limited edition).
  limited: product("SC-ZIM-009", "aurora-over-a-frozen-lake", "zorza-nad-zamarznietym-jeziorem", "Aurora over a frozen lake"),
  // In stock, two special prices apart: -29% with the label "Last jars".
  reduced: product("SC-WIO-010", "laundry-on-the-line", "pranie-na-sznurku", "Laundry on the line"),
  // A simple product among the tiles of the Silence category.
  tile: product("SC-WIO-004", "first-snowdrops", "pierwsze-przebisniegi", "First snowdrops"),
  // A tile of the listing category with no label and no reduction (34.99).
  plain: product("SC-WIO-002", "smell-of-earth-after-rain", "zapach-ziemi-po-deszczu", "Smell of earth after rain"),
  // Simple with a special price: `outlet_sku`, 33.99 down to 19.99.
  outlet: product("SC-ZIM-010", "new-year-countdown", "sylwestrowe-odliczanie", "New Year countdown"),
  // Custom: sold on enquiry, no price: `custom_sku`.
  unpriced: product("SC-NAM-001", "a-moment-with-a-name", "chwila-z-imieniem", "A moment with a name"),
  // Configurable (size x light colour) with three pictures: `configurable_sku`.
  configurable: product("SC-ZIM-001", "first-snow", "pierwszy-snieg", "First snow"),
  // Configurable with sizes, light colours and variants sold out (see STOCK_ALERT): `stock_alert_configurable_url_key`.
  alerting: product("SC-DOM-001", "a-hug", "przytulenie", "A hug"),
  // Bundle: `bundle_sku`.
  bundle: product("SC-ZES-004", "new-job-pack", "pakiet-na-nowa-prace", "New job pack"),
};

// A variant listed as its own tile in the listing category (matrix lists a configurable's variants as SIMPLE rows with
// `parent_sku` / `parent_url_key`); it has a page of its own too, but links open its parent with it chosen.
export const VARIANT = {
  sku: "SC-DOM-002-K-BUR",
  name: "Sunday morning – Pocket, amber",
  url_key: "sunday-morning-kieszonkowa-bursztyn",
  parent: { sku: "SC-DOM-002", url_key: "sunday-morning", name: "Sunday morning" },
};
export const variant_path = (v: typeof VARIANT) => `/product/${v.parent.url_key}?variant=${v.sku}`;

// Checkout of the channel, by the names the storefront shows on a page of each language (`name_t9n` of
// fixtures/demo/base/50-checkout.nk.yaml). Shipping: courier 14.99, locker 9.99, pick-up at the shop free; payment:
// transfer or cash. METHODS is the set of LANGUAGE, the one the specs read.
export const CHECKOUT_METHODS = {
  en: {
    shipping: "Moments courier",
    locker: "Pick-up at a Moments Locker",
    shop: "Pick-up at the shop on Zegarmistrzów",
    transfer: "Bank transfer",
    cash_on_delivery: "Cash on delivery",
  },
  pl: {
    shipping: "Kurier Chwil",
    locker: "Odbiór w Skrzynce Chwil",
    shop: "Odbiór w sklepiku przy Zegarmistrzów",
    transfer: "Przelew tradycyjny",
    cash_on_delivery: "Płatność przy odbiorze",
  },
};
export const METHODS = CHECKOUT_METHODS[LANGUAGE];
// The only country the channel delivers to.
export const COUNTRY = { name: "Poland", code: "PL", dialling_code: "+48", postcode: "00-001", city: "Warsaw" };
export const GUEST_EMAIL = "guest-e2e@example.com";


// Categories, by the url key of LANGUAGE. `listing` is a leaf with fourteen tiles on one page, no pagination
// (`breath` holds A calm breath, a configurable with its six variants and a few more); the menu is Moods >
// Calm > Silence, next to Joy and Occasions.
export const CATEGORIES = {
  listing: {
    url_key: "breath",
    pl_url_key: "oddech",
    name: "Breath",
    pl_name: "Oddech",
    description: "Jars of moments for a short break during the day.",
    tiles: 14,
    // Breadcrumbs above it (Home > ...), by name.
    trail: ["Moods", "Calm"],
  },
  // Holds the reduced products (-29% with "Last jars", -41%).
  reduced: { url_key: "rescued-moments", pl_url_key: "chwile-z-odzysku", name: "Rescued moments" },
  // Holds the products sold on enquiry (no price).
  unpriced: { url_key: "made-to-order", pl_url_key: "na-zamowienie", name: "Made to order" },
  // A category without a product of its own (its children hold them): the listing says "No products".
  empty: { url_key: "joy", pl_url_key: "radosc", name: "Joy" },
  menu_root: { url_key: "moods", pl_url_key: "nastroje", name: "Moods", pl_name: "Nastroje" },
  menu_branch: { url_key: "calm", pl_url_key: "spokoj", name: "Calm" },
  menu_leaf: { url_key: "silence", pl_url_key: "cisza", name: "Silence" },
  menu_sibling: { url_key: "joy", pl_url_key: "radosc", name: "Joy" },
  menu_other_root: { url_key: "occasions", pl_url_key: "okazje", name: "Occasions" },
};
export const catalog_path = (c: { url_key: string }) => `/catalog/${c.url_key}`;

// The root categories of the menu (MENU_CINFGURATION of the build), in the order the header shows them.
export const MENU_ROOTS = ["Moods", "Occasions", "Seasons", "Collections", "Sets and calendars", "Made to order", "Accessories", "Rescued moments"];

// What the specifications of PRODUCTS.alerting list: the brand, a single value, a number and a multi-select (Gift
// options) whose values are joined in one row.
export const SPECS = {
  brand: "Homecoming Station",
  collection: "Warmth of Home",
  weight: "65 g",
  collection_label: "Collection",
  weight_label: "Memory weight",
  multi_label: "Gift options",
  multi_values: "Ribbon, Label with a name, Gift box",
};
// Every demo product has three pictures.
export const PICTURES = 3;

// The home page (CMS document `home`): the headline of its first banner.
export const HOME = { hero: "The first snow is already in the jars" };

// Search: "shelf" finds six products (three shelves, a lamp and more), "snow" fifteen (one page of sixteen). Narrowed
// to the collection Four Seasons, "shelf" keeps one product.
export const SEARCH = {
  phrase: "shelf",
  results: 6,
  narrowed_results: 1,
  narrowed_first: "Conkers in your pocket",
  other_phrase: "snow",
  other_results: 15,
};

// The catalog filters of the listing category: the collection (attribute `series`, URL parameter `q_series`).
// Warmth of Home picks seven of its fourteen tiles, First Times is a collection the category has no tile of.
export const FILTER = {
  param: "q_series",
  chosen: { label: "Warmth of Home", value: "domowe-cieplo", tiles: 7, first: "Sunday morning" },
  absent: { label: "First Times", value: "pierwsze-razy" },
  // The collection Four Seasons, a filter of the search too.
  search: { label: "Four Seasons", value: "cztery-pory-roku" },
};

// The specification links of PRODUCTS.simple: a value that is a catalog filter links to the listing of the product's
// category (its url_key in the page's language) with the filter in the query; one that is not stays plain text.
export const SPEC_LINKS = {
  category: "silence-collection",
  pl_category: "kolekcja-cisza",
  filters: [
    { text: "Silence", query: "q_series=cisza" },
    { text: "Morning", query: "q_pora-dnia=poranek" },
  ],
  plain_text: "17 °C",
};

// The options of PRODUCTS.alerting as the picker names them: a variant is a light colour and a size; the Jar in rose is
// sold out, the Jar in amber is in stock.
export const OPTIONS = {
  sold_out_colour: /rose/,
  in_stock_colour: /amber/,
  size: /^Jar\b/,
  sold_out_label: "Light colour rose, Size Jar",
};

// A company's entry of the address book (Polish: the channel delivers to Poland only).
export const COMPANY = {
  street: "Florianska 43",
  city: "Krakow",
  postcode: "31-021",
  telephone: "123456789",
  name: "Tester Sp. z o.o.",
  tax_id: "5252344078",
};

// The variants of PRODUCTS.alerting (A hug: sizes Pocket / Jar / Crate, light colours): the Jar in amber is in stock
// (40), the Jar in rose and the Crate in gold are sold out (0). The seed's own waiting requests sit on `demand`
// (package role `stock_alert_demand_sku`): no spec touches it.
export const VARIANTS = {
  in_stock: "SC-DOM-001-S-BUR",
  sold_out: "SC-DOM-001-S-ROZ",
  demand: "SC-DOM-001-X-ZLO",
};

// The blog (ContentDB `blog-post` documents and the /blog pages of the storefront). The posts of the package are the
// test overlay's, published on the hidden channel `sloik-bdd` and routed as `bdd-post-*`; the demo channel's journal
// is made of CMS pages (/dziennik-*), so a storefront built for CHANNEL has no /blog post, author or category to
// show. The specs that need them are skipped until the demo channel publishes posts.
// The journal pages of the demo channel are CMS pages, covered by journal.spec.ts.
export const BLOG = {
  published: false,
  reason: "the demo channel publishes no blog post under /blog: the package's posts (bdd-post-*) are on the hidden channel sloik-bdd",
  slugs: {
    ai: "bdd-post-ai-in-e-commerce",
    getting_started: "bdd-post-getting-started",
    sustainable: "bdd-post-sustainable-shopping",
    author: "bdd-anna-kowalska",
  },
};

// Delivery to a pickup point: the locker method is a `pickup_point` method, which takes the points of every type
// (lib/delivery-points/point-types.ts); WAW01A stands at 52.2297, 21.0122 in Warszawa (the seed spells the city the
// Polish way), next to a Punkt Chwil and a showroom.
export const PICKUP = {
  method: new RegExp(METHODS.locker),
  other_types: ["Punkt Chwil Warszawa Centrum", "Salon Chwil Warszawa Mokotów"],
  carrier: "Skrzynka Chwil",
  search: "Warszawa",
  point: "Skrzynka Chwil WAW01A",
  point_address: "ul. Słoikowa 10, 00-624 Warszawa",
  postcode_city: "00-624 Warszawa",
  geolocation: { latitude: 52.2297, longitude: 21.0122 },
};

// Discount rules of the demo channel (package `discount-rules.json`): CIEPLO10 takes 10 % off a first order, guests
// included, no dates (the carts of these specs: 19.99 -> 17.99, twice 39.98 -> 35.98). WYPRZEDAZ (20 %) runs in a
// season only. The gift rule SLOIK_PREZENT_150 (code PREZENT150) gives one accessory from 150.00 up, counted after the
// discounts; CIEPLO10 combines with it.
export const DISCOUNT = { code: "CIEPLO10", unknown_code: "NOT-A-CODE" };
export const GRATIS = {
  threshold: "150.00",
  // Two shelves for three jars are over it (2 x 79.99), one is not.
  product: { sku: "SC-AKC-001", url_key: "shelf-for-three-jars", pl_url_key: "polka-na-trzy-sloiki", name: "Shelf for three jars" },
  // Two of the pool's eight accessories (a picked gift costs 1.00 here, as in the cart's total).
  gift: { sku: "SC-AKC-008", name: "Cotton ribbon", price: "1.00" },
  other_gift: { sku: "SC-AKC-009", name: "Labels to write on", price: "1.00" },
};

// The CMS documents of the demo layer (universe/content/pages): the home page, the workshop, the contact and the
// delivery pages, in English.
export const CMS = {
  pages: [
    { path: "/", heading: "Jar of Moments. Moments closed in jars", text: HOME.hero },
    { path: "/about", heading: "About the Jar of Moments workshop", text: "How we work" },
    { path: "/contact", heading: "Contact the Jar of Moments workshop", text: "Write to us" },
    { path: "/shipping", heading: "Jar delivery. Methods and costs", text: "Delivery in Poland" },
  ],
  // A link written into the text of the terms (a legal page): `<a href="/shipping">Delivery</a>`, "Dostawa" in Polish.
  text_link: { page: "/terms", href: "/shipping", name: "Delivery", heading: "Jar delivery. Methods and costs" },
  home: {
    hero: HOME.hero,
    // The button of the first banner: written as `/product/SC-ZIM-001` in the document.
    product_link: { label: "See the moment", url_key: "first-snow", name: "First snow" },
    moods: {
      title: "Pick a moment by mood",
      names: ["Calm", "Joy", "Courage", "Warmth", "Wonder"],
      link: "Feel the calm",
      href: "/mood-spokoj",
    },
    // Product sliders of a category: the section's title and how many cards it lists.
    sliders: [
      { title: "Opened most often", cards: 5 },
      { title: "Sets and calendars", cards: 6 },
    ],
    workshop: { title: "What else you will find in the workshop", link: "Read the Journal", href: "/blog" },
  },
  footer: {
    columns: ["The workshop", "Shopping", "The formal part"],
    link: { label: "About us", path: "/about" },
  },
};
