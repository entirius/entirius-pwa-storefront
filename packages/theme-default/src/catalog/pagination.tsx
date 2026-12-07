// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";
import { useListingPage } from "@entirius/storefront-sdk/catalog/listing";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@theme/ui/pagination";

// Previous and next page; nothing on a single page. Both bars (above and under the grid) page the same list.
export function ListingPagination({ className }: { className?: string }) {
  const { pagination } = useListingPage();
  const { page, has_prev, has_next, go, pending } = pagination;
  const pathname = usePathname() ?? "";
  const search_params = useSearchParams();
  if (!has_prev && !has_next) return null;

  const disabled = pending ? "pointer-events-none opacity-50" : "";

  // Real address of a page (the other current parameters stay, the first page has no `page`), for crawlers, new tabs
  // and copying; a plain click pages in place.
  const href_for = (to: number) => {
    const params = new URLSearchParams(search_params?.toString());
    if (to > 1) params.set("page", String(to));
    else params.delete("page");
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  };
  const open = (to: number) => (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };

  return (
    <Pagination className={className}>
      <PaginationContent>
        {has_prev && (
          <PaginationItem>
            <PaginationPrevious
              href={href_for(page - 1)}
              rel="prev"
              onClick={open(page - 1)}
              className={disabled}
            />
          </PaginationItem>
        )}
        {has_next && (
          <PaginationItem>
            <PaginationNext
              href={href_for(page + 1)}
              rel="next"
              onClick={open(page + 1)}
              className={disabled}
            />
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}
