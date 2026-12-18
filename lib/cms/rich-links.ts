// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { resolve_cms_href } from "@/lib/cms/links";
import { profile_path } from "@/lib/profile-path";

// An <a> start tag; a quoted attribute value may hold ">" (`title="a > b"`). `\b` keeps <abbr> and <area> out.
const ANCHOR = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
// One attribute of a start tag: its name and, if it has one, its value as written (quoted or bare).
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
// A path of the shop: one leading slash. `//host` and `/\host` leave the shop.
const SHOP_PATH = /^\/(?![/\\])/;

type Attribute = { name: string; value: string | undefined; quote: string };

function parse(body: string): Attribute[] {
  return [...body.matchAll(ATTRIBUTE)].map(([, name, raw]) => {
    const quote = raw && (raw[0] === '"' || raw[0] === "'") ? raw[0] : "";
    return { name, value: raw === undefined ? undefined : quote ? raw.slice(1, -1) : raw, quote };
  });
}

function serialize(attributes: Attribute[]): string {
  return attributes
    .map(({ name, value, quote }) => {
      if (value === undefined) return ` ${name}`;
      const q = quote || '"';
      return ` ${name}=${q}${value}${q}`;
    })
    .join("");
}

// A link to the shop inside HTML the core hands to the theme (CMS rich text, a category's or a product's
// description) gets what a CMS button's <Link> gets: the editor's convention (`/p/<key>`, `/c/<key>`) as the route,
// a profile prefix typed in the CMS replaced by the visitor's (`country`), no `target` (the CMS editor puts
// `_blank` on every link) and no `nofollow` in `rel` (it does that too; within the shop it would keep search engines
// from following the shop's own pages). Any other link (another site, `mailto:`, `#fragment`, a relative path) is
// left as written. The theme's RichText still sanitizes the result; the core navigates these links without a
// reload (lib/storefront/rich-text-links.ts).
export function local_links(html: string, country: string | null | undefined): string {
  if (!html.includes("<")) return html;
  return html.replace(ANCHOR, (tag: string, body: string) => {
    const attributes = parse(body);
    const href = attributes.find((a) => a.name.toLowerCase() === "href");
    if (!href?.value || !SHOP_PATH.test(href.value)) return tag;
    href.value = profile_path(country, resolve_cms_href("internal", href.value));
    const kept = attributes.flatMap((a): Attribute[] => {
      const name = a.name.toLowerCase();
      if (name === "target") return [];
      if (name !== "rel" || a.value === undefined) return [a];
      const rel = a.value.split(/\s+/).filter((token) => token && token.toLowerCase() !== "nofollow");
      return rel.length ? [{ ...a, value: rel.join(" ") }] : [];
    });
    return `${tag.slice(0, 2)}${serialize(kept)}>`;
  });
}

// Every string of a CMS document with its links made local: the rich-text fields are strings anywhere in the
// sections and tiles (`description`, `wysiwyg`, an FAQ `answer`), so the document is walked whole. A string without
// a link comes back as it was.
export function local_document_links<T>(value: T, country: string | null | undefined): T {
  if (typeof value === "string") return (value.includes("<a") || value.includes("<A") ? local_links(value, country) : value) as T;
  if (Array.isArray(value)) return value.map((item) => local_document_links(item, country)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, local_document_links(item, country)])) as T;
  }
  return value;
}
