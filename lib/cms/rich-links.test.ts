// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it, vi } from "vitest";
import { local_document_links, local_links } from "./rich-links";

// The shop's country profiles: `default` (no prefix) and `pl`.
vi.mock("@/_CONFIG/countries.config.json", () => ({ default: { default: {}, pl: {} } }));

// What the CMS editor (TipTap) saves for every link.
const TIPTAP = 'target="_blank" rel="noopener noreferrer nofollow"';

describe("local_links", () => {
  it("gives a shop path the visitor's profile, without target and nofollow", () => {
    const html = `<p>See <a ${TIPTAP} href="/shipping">delivery</a>.</p>`;
    expect(local_links(html, "pl")).toBe('<p>See <a rel="noopener noreferrer" href="/pl/shipping">delivery</a>.</p>');
    expect(local_links(html, "default")).toBe('<p>See <a rel="noopener noreferrer" href="/shipping">delivery</a>.</p>');
    expect(local_links(html, null)).toBe('<p>See <a rel="noopener noreferrer" href="/shipping">delivery</a>.</p>');
  });

  it("drops a rel of nofollow alone, keeps every other attribute as written", () => {
    expect(local_links('<a class="x" rel="nofollow" href="/about" title="About us">a</a>', "pl")).toBe(
      '<a class="x" href="/pl/about" title="About us">a</a>',
    );
  });

  it("reads the CMS link convention and replaces a profile typed in the CMS", () => {
    expect(local_links('<a href="/p/first-snow">a</a>', "pl")).toBe('<a href="/pl/product/first-snow">a</a>');
    expect(local_links('<a href="/c/moods?page=2">a</a>', "default")).toBe('<a href="/catalog/moods?page=2">a</a>');
    expect(local_links('<a href="/pl/contact">a</a>', "default")).toBe('<a href="/contact">a</a>');
    expect(local_links('<a href="/">home</a>', "pl")).toBe('<a href="/pl">home</a>');
  });

  it("keeps the query and fragment, entities included", () => {
    expect(local_links('<a href="/product/x?variant=SC-1&amp;y=2#reviews">a</a>', "pl")).toBe(
      '<a href="/pl/product/x?variant=SC-1&amp;y=2#reviews">a</a>',
    );
  });

  it.each([
    `<a ${TIPTAP} href="https://other.example/page">a</a>`,
    '<a href="//other.example/page">a</a>',
    '<a href="/\\other.example">a</a>',
    '<a href="mailto:shop@example.com">a</a>',
    '<a href="#cookie-consents">a</a>',
    '<a href="shipping">a</a>',
    "<a>no address</a>",
    '<abbr title="/x">x</abbr> <area href="/x">',
  ])("leaves %s as written", (html) => {
    expect(local_links(html, "pl")).toBe(html);
  });

  it("parses quotes the way a browser does: single, bare, upper case, '>' and href= inside a value", () => {
    expect(local_links("<A HREF='/about' TARGET=_blank>a</A>", "pl")).toBe("<A HREF='/pl/about'>a</A>");
    expect(local_links("<a href=/about>a</a>", "pl")).toBe('<a href="/pl/about">a</a>');
    expect(local_links('<a title="a > b href=/x" href="/about">a</a>', "pl")).toBe(
      '<a title="a > b href=/x" href="/pl/about">a</a>',
    );
  });

  it("rewrites every link of the text", () => {
    expect(local_links('<a href="/shipping">a</a> and <a href="/returns">b</a>', "pl")).toBe(
      '<a href="/pl/shipping">a</a> and <a href="/pl/returns">b</a>',
    );
  });
});

describe("local_document_links", () => {
  it("walks a CMS document's sections and tiles, other values untouched", () => {
    const content = {
      sections_order: ["s1"],
      sections: { s1: { title: "Terms", description: '<p><a href="/shipping">delivery</a></p>', width: 2 } },
      tiles: { t1: { accordion_tile: [{ label: "Returns", wysiwyg: '<a href="/returns">returns</a>' }], on: true } },
    };
    expect(local_document_links(content, "pl")).toEqual({
      sections_order: ["s1"],
      sections: { s1: { title: "Terms", description: '<p><a href="/pl/shipping">delivery</a></p>', width: 2 } },
      tiles: { t1: { accordion_tile: [{ label: "Returns", wysiwyg: '<a href="/pl/returns">returns</a>' }], on: true } },
    });
  });
});
