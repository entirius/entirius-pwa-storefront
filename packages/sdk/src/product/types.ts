// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The shapes a theme renders. The core's normalizers produce them from the API; a theme never sees raw API data.

// Amounts stay raw strings; the text is made at render time by price_lines() (@entirius/storefront-sdk/i18n/price-lines),
// so the active language decides the separators, the currency symbol and the "From" / "Price on request" words.
export type Price = {
  gross: string;
  currency: string;
  // Only present when a special price applies.
  final_gross?: string;
  // CONFIGURABLE: `gross` is the lowest price of its variants ("From X").
  from?: true;
};

export type MediaSource = { uri: string; width: number; height: number };
// Every picture in its sizes; a component shows the first one.
export type ProductMedia = MediaSource[][];

export type ProductBadge = { idx: string; name: string };

export type SpecRow = {
  idx: string | null;
  name: string;
  value: string;
  parts: { label: string; value_idx: string | null }[];
};

export type SpecGroup = {
  name: string | null; // null: attributes without a group
  rows: SpecRow[];
};

export type Story = { idx: string; name: string; html: string };

// color_hash: "#RGB" / "#RRGGBB" from the option's extension, null for a pattern or a text option.
export type VariantOption = { value: string; label: string; color_hash: string | null };

// One axis of a configurable product (size, colour, ...). Feature names come from the backend.
// swatch: the API's widget_type is "Swatch_Visual" (colours), so options with a color_hash draw as swatches.
export type VariantAxis = { idx: string; label: string; swatch: boolean; options: VariantOption[] };

// The configurable product a variant belongs to.
export type ProductParent = { sku: string; url_key: string };

// One product as the cart and the wishlist keep it (localStorage CART and WL): the same shape in both, the cart adds
// only the quantity. `sku` is the target: the chosen variant, or the product itself. A variant opens its parent's
// page with itself chosen (`?variant=`), even where it has a page of its own. `url_key` is the one the product came
// with (a variant chosen on its parent's page: the parent's, the variants answer carries none). Values are kept as
// the API sends them: data the backend got wrong shows wrong, nothing here repairs it.
export type StoredProduct = {
  sku: string;
  url_key: string;
  parent: ProductParent | null;
  name: string;
  price: Price | null;
  media: ProductMedia;
  // Missing on items saved before the type was kept.
  product_type?: string;
  description: string;
};

export type WishlistItem = StoredProduct;
