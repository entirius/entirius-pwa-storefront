// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// A click on a link, as much of it as the choice below needs.
export type LinkClick = {
  // The link's address, resolved against the page (`a.href`).
  href: string;
  // Its `target`, "" without one.
  target: string;
  download: boolean;
  button: number;
  // A modifier key held (a new tab or window, a download).
  modified: boolean;
  // Inside the HTML of the SDK's RichText (`[data-rich-text]`).
  in_rich_text: boolean;
};

type Here = { origin: string; pathname: string; search: string };

// Where the client router takes a click on a link in rich text, or null to leave it to the browser: a plain click
// on a link to this shop, not one to another site, to a new tab, to a download, or to a fragment of this page.
export function client_route(click: LinkClick, here: Here): string | null {
  if (!click.in_rich_text || click.button !== 0 || click.modified || click.download) return null;
  if (click.target && click.target !== "_self") return null;
  if (!URL.canParse(click.href)) return null;
  const url = new URL(click.href);
  if (url.origin !== here.origin) return null;
  if (url.hash && url.pathname === here.pathname && url.search === here.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

// Rich text is HTML (CMS content, a category's or a product's description): its links are plain <a>, which the
// browser follows with a full page load. One listener on the document sends a plain click on a shop link through the
// client router instead, as a <Link> would; the core has already given those links the visitor's profile prefix
// (lib/cms/rich-links.ts). A handler that called preventDefault first (the cookie preferences link) keeps the click.
export function useRichTextLinks(): void {
  const router = useRouter();
  useEffect(() => {
    const on_click = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      const route = client_route(
        {
          href: link.href,
          target: link.target,
          download: link.hasAttribute("download"),
          button: event.button,
          modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
          in_rich_text: link.closest("[data-rich-text]") !== null,
        },
        window.location,
      );
      if (!route) return;
      event.preventDefault();
      router.push(route);
    };
    document.addEventListener("click", on_click);
    return () => document.removeEventListener("click", on_click);
  }, [router]);
}
