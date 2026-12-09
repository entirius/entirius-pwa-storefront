// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { ProductParent, StoredProduct } from "@entirius/storefront-sdk/product";
import type { ProductCardData } from "@entirius/storefront-sdk/product/card";
import { VARIANT_PARAM } from "@/app/[customer_country]/(product)/product/[product_url_key]/_components/variant-selection";

// The page of a product, one rule for tiles, search rows, the cart and the wishlist: a variant opens its parent with
// itself chosen (even where it has a page of its own), anything else its own page. Keys are used as the API sent
// them: a key the backend left out gives a link that does not open, which shows the data, not hides it.
export function product_href(product: { sku: string; url_key: string; parent?: ProductParent | null }): string {
  if (product.parent) return `/product/${product.parent.url_key}?${VARIANT_PARAM}=${encodeURIComponent(product.sku)}`;
  return `/product/${product.url_key}`;
}

// The shape the cart and the wishlist keep (StoredProduct) of a product from the API or a card, its values as they
// came: nothing is repaired or made up.
export function stored_product(product: ProductCardData): StoredProduct {
  return {
    sku: product.sku,
    url_key: product.url_key,
    parent: product.parent ?? null,
    name: product.name,
    price: product.price,
    media: product.media,
    product_type: product.product_type,
    description: product.description ?? "",
  };
}
