// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { CmsButtonLook, CmsLink } from "@entirius/storefront-sdk/cms";
import { is_absolute_link, link_target, parse_internal, shop_path } from "@/lib/url-keys";

// `internal` is what the CMS editor saves (`custom_buttons[].type`), with the CMS link convention in `url`:
// `/p/<url_key>` product, `/c/<url_key>` category, the whole route (`/product/<url_key>`, `/catalog/<url_key>`),
// either with a country profile prefix (`/pl/...`), anything else a CMS page route. The other types are explicit
// targets.
export type CmsButtonType = "internal" | "catalog" | "product" | "cms" | "external";

const TYPES = new Set<string>(["internal", "catalog", "product", "cms", "external"]);
const LOOKS = new Set<string>(["default", "leading", "destructive", "outline", "secondary", "ghost", "link"]);

// CMS link convention → storefront route (the country prefix comes from <Link>).
function resolve_internal(url: string): string {
  if (is_absolute_link(url)) return url;
  const parsed = parse_internal(url);
  // `/c/` with no key has no catalog root to land on — the home page lists categories.
  if (parsed?.kind === "catalog" && !parsed.key) return "/";
  if (parsed?.key) return `/${parsed.kind}/${parsed.key}${parsed.rest}`;
  return shop_path(url);
}

// `key`: the active language's url key of the catalog / product the button points at (replaces the typed one).
export function resolve_cms_href(type: CmsButtonType, url: string, key?: string): string {
  switch (type) {
    case "internal": {
      const target = link_target(type, url);
      if (!key || !target) return resolve_internal(url);
      return `/${target.kind}/${key}${parse_internal(url)?.rest ?? ""}`;
    }
    case "catalog":
      return `/catalog/${key ?? url}`;
    case "product":
      return `/product/${key ?? url}`;
    case "cms":
      return `/${url}`;
    case "external":
      return url;
  }
}

// The editor's buttons (`custom_buttons`, `buttons`: `[{ url, label, type, dye }]`) with their addresses;
// `keys`: the active language's url keys, by `<kind>:<typed key>`. A button without a label or an address is left
// out.
export function cms_links(value: unknown, keys: ReadonlyMap<string, string>): CmsLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row): CmsLink[] => {
    const { url, label, type, dye } = (row ?? {}) as Record<string, unknown>;
    if (typeof url !== "string" || !url || typeof label !== "string" || !label) return [];
    const kind: CmsButtonType = typeof type === "string" && TYPES.has(type) ? (type as CmsButtonType) : "internal";
    const target = link_target(kind, url);
    const href = resolve_cms_href(kind, url, target ? keys.get(`${target.kind}:${target.key}`) : undefined);
    // An absolute address or a bare fragment is no shop path, whatever its type: it gets no profile prefix.
    const external = kind === "external" || is_absolute_link(url);
    return [
      {
        label,
        href,
        external,
        // A bare "#fragment" is an in-page link (for example the cookie preferences marker): same tab.
        new_tab: kind === "external" && !url.startsWith("#"),
        look: typeof dye === "string" && LOOKS.has(dye) ? (dye as CmsButtonLook) : null,
      },
    ];
  });
}
