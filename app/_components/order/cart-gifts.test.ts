// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it } from "vitest";
import type { I18n } from "@entirius/storefront-sdk/i18n";
import type { Cart, GratisRule } from "@/utils/NORMALIZERS/cart.normalizer";
import type { GiftSetter } from "@/app/_components/order/use-cart-gifts";
import { gift_picker } from "./cart-gifts";

const i18n = { t: (key: string) => key, price: (amount: string | null) => `PLN ${amount}` } as unknown as I18n;
const gifts = { failed: false, pending: false } as unknown as GiftSetter;
const rule = (max_quantity: number): GratisRule => ({
  code: "PREZENT150",
  name: "Gift",
  items: [{ sku: "G", price: "1.00" }],
  max_quantity,
  next_tier_quantity: null,
});
const cart = (extra: Partial<Cart>): Cart =>
  ({
    currency: "PLN",
    gifts: [],
    discounts: [],
    errors: [],
    gratis: { amount_missing: "70.01", nearest_tier_price: "150.00" },
    ...extra,
  }) as unknown as Cart;
const refused = [{ code: "DISCOUNT_CODE_INVALID", message: "", scope: "discounts", sku: null, discount_code: "PREZENT150" }];

describe("gift_picker", () => {
  it("says the gift was removed when the cart refused its rule, also while the rule is listed as not yet available", () => {
    for (const max of [0, 1]) {
      const picker = gift_picker(i18n, cart({ errors: refused }), [rule(max)], {}, gifts);
      expect(picker?.removed, `max ${max}`).toBe(true);
    }
  });

  it("does not, for a cart that never had a gift or whose refused code is another one", () => {
    expect(gift_picker(i18n, cart({}), [rule(0)], {}, gifts)?.removed).toBe(false);
    const other = [{ ...refused[0], discount_code: "CIEPLO10" }];
    expect(gift_picker(i18n, cart({ errors: other }), [rule(0)], {}, gifts)?.removed).toBe(false);
  });
});
