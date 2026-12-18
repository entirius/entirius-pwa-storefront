// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { describe, expect, it, vi } from "vitest";
import { resolve_media_url } from "@/utils/media-url";
import type { BlogPost } from "@/utils/NORMALIZERS/blog-post.normalizer";
import { DEFAULT_OG_IMAGES, brand_url } from "@/lib/brand";
import { SITE_NAME, SITE_URL, https_urls, text_list } from "./config";
import {
  build_blog_author_jsonld,
  build_blog_author_metadata,
  build_blog_list_jsonld,
  build_blog_post_jsonld,
  build_blog_post_metadata,
  build_catalog_jsonld,
  build_catalog_metadata,
  build_cms_page_metadata,
  build_organization_jsonld,
  build_page_open_graph,
  build_product_jsonld,
  build_product_metadata,
  build_website_jsonld,
  cms_page_robots,
  sitemap_unlisted,
} from "./build";

// The fixtures below are written against the SEO mapping of _CONFIG.example: a shop's own _CONFIG (one from an older
// release, or a mapping of its own) must not turn these tests red. The rest of the shop's config stays as it is, and
// only the named `SEO` export changes: lib/seo/config.ts is the one reader of the mapping.
vi.mock("@/_CONFIG/app.config.json", async (importOriginal) => {
  const shop = await importOriginal<typeof import("@/_CONFIG/app.config.json")>();
  const { SEO } = await import("@/_CONFIG.example/app.config.json");
  return { ...shop, SEO };
});

// Shapes of products/?include=full and categories/?url_key=, read through that mapping.
const PRODUCT = {
  name: "Office Chair",
  sku: "CH-1",
  url_key: "office-chair",
  meta_title: "",
  meta_description: "",
  short_description: "",
  description: `<p>An executive office chair ${"with ergonomic support ".repeat(10)}</p>`,
  media: [],
  main_image: { type: "picture", position: 1, source_set: [{ width: 512, source: "/media/chair.png" }] },
  price: { currency: "eur", gross: "619.13", final_gross: "619.13" },
  on_stock: false,
  brands: [{ name: "Quasar" }],
};

const CATEGORY = {
  name: "Office Toys",
  url_key: "office-toys",
  meta_title: "",
  meta_description: "",
  description: "<p>Office seating</p>",
  image_url: "/media/category/toys.jpg",
  og_image_url: null,
  noindex: true,
  nofollow: false,
  breadcrumbs: [{ name: "Toys", url_key: "toys" }],
};

const CTX = { country: "default" };

describe("product SEO", () => {
  it("metadata: plain-text description of at most 160 characters, picture from main_image when media is empty", () => {
    const meta = build_product_metadata(PRODUCT, CTX);
    expect(meta.description).toMatch(/^An executive office chair with ergonomic support .*…$/);
    expect((meta.description as string).length).toBeLessThanOrEqual(160);
    expect(meta.openGraph?.images).toEqual([resolve_media_url("/media/chair.png")]);
  });

  it("JSON-LD: full description, image, availability and upper-case currency", () => {
    const ld = build_product_jsonld(PRODUCT, CTX);
    expect(ld.description).not.toMatch(/[<…]/);
    expect(ld.image).toEqual([resolve_media_url("/media/chair.png")]);
    expect(ld.offers).toMatchObject({
      price: "619.13",
      priceCurrency: "EUR",
      availability: "https://schema.org/OutOfStock",
    });
  });
});

describe("catalog SEO", () => {
  it("metadata: description, absolute image, robots from noindex/nofollow", () => {
    const meta = build_catalog_metadata(CATEGORY, CTX);
    expect(meta.description).toBe("Office seating");
    expect(meta.openGraph?.images).toEqual([resolve_media_url("/media/category/toys.jpg")]);
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("metadata: no robots for an indexable category", () => {
    expect(build_catalog_metadata({ ...CATEGORY, noindex: false }, CTX).robots).toBeUndefined();
  });

  it("canonical and og:url name the page from the second on", () => {
    const meta = build_catalog_metadata(CATEGORY, { ...CTX, page: 2 });
    expect(meta.alternates?.canonical).toBe("/catalog/office-toys?page=2");
    expect(meta.openGraph?.url).toBe("/catalog/office-toys?page=2");
    expect(build_catalog_metadata(CATEGORY, { country: "pl", page: 3 }).alternates?.canonical).toBe(
      "/pl/catalog/office-toys?page=3",
    );
  });

  it("hreflang languages only on the first page: a later page names itself alone", () => {
    const languages = { en: "/catalog/office-toys", "pl-PL": "/pl/catalog/office-toys" };
    expect(build_catalog_metadata(CATEGORY, { ...CTX, languages }).alternates?.languages).toEqual(languages);
    expect(build_catalog_metadata(CATEGORY, { ...CTX, page: 1, languages }).alternates?.languages).toEqual(languages);
    expect(build_catalog_metadata(CATEGORY, { ...CTX, page: 2, languages }).alternates?.languages).toBeUndefined();
  });

  it.each([undefined, 0, 1])("canonical stays the bare address for page %s", (page) => {
    const meta = build_catalog_metadata(CATEGORY, { ...CTX, page });
    expect(meta.alternates?.canonical).toBe("/catalog/office-toys");
    expect(meta.openGraph?.url).toBe("/catalog/office-toys");
  });

  it("JSON-LD: CollectionPage with description and image, then the breadcrumbs", () => {
    const [page, trail] = build_catalog_jsonld(CATEGORY, CTX);
    expect(page).toMatchObject({
      "@type": "CollectionPage",
      description: "Office seating",
      image: resolve_media_url("/media/category/toys.jpg"),
    });
    expect(trail).toMatchObject({ "@type": "BreadcrumbList" });
  });
});

describe("page open graph", () => {
  it("names the address and keeps the site-wide name, type and images", () => {
    expect(build_page_open_graph("/o-nas")).toEqual({
      url: "/o-nas",
      siteName: SITE_NAME,
      type: "website",
      images: DEFAULT_OG_IMAGES,
    });
  });
});

// A normalized post (NORM_BLOG_POST) with a FAQ.
const POST: BlogPost = {
  slug: "erp-integration",
  language: "en",
  title: "ERP integration",
  cover: null,
  seo: {
    title: "ERP integration | Shop",
    description: "How to connect a shop to an ERP.",
    og_title: "Connect your shop to an ERP",
    og_description: "Data in sync",
    image: "/media/cover.png",
  },
  category: { name: "E-commerce", url_key: "e-commerce" },
  authors: [{ name: "Anna Kowalska", slug: "anna-kowalska", role: "Editor in Chief", bio: "", photo: null }],
  published_at: "2026-10-20T10:00:00Z",
  updated_at: "2026-10-26T08:00:00Z",
  prev: null,
  next: null,
  content: { sections: {}, tiles: {}, sections_order: [], tiles_order: {} },
  toc: [],
  faq: { title: "FAQ", items: [{ question: "How long?", answer: "<p>A <strong>week</strong>.</p>" }] },
};

describe("blog post SEO", () => {
  it("metadata: an article with its dates, authors, section and absolute image", () => {
    const meta = build_blog_post_metadata(POST, { country: "pl" });
    expect(meta.title).toBe("ERP integration | Shop");
    expect(meta.alternates?.canonical).toBe("/pl/blog/erp-integration");
    expect(meta.openGraph).toMatchObject({
      type: "article",
      title: "Connect your shop to an ERP",
      description: "Data in sync",
      images: [resolve_media_url("/media/cover.png")],
      publishedTime: "2026-10-20T10:00:00Z",
      modifiedTime: "2026-10-26T08:00:00Z",
      authors: ["Anna Kowalska"],
      section: "E-commerce",
    });
  });

  it("JSON-LD: BlogPosting, FAQPage with plain-text answers, then the breadcrumbs", () => {
    const [posting, faq, trail] = build_blog_post_jsonld(POST, CTX, [{ name: "Blog", path: "/blog" }]);
    expect(posting).toMatchObject({
      "@type": "BlogPosting",
      headline: "ERP integration",
      datePublished: "2026-10-20T10:00:00Z",
      dateModified: "2026-10-26T08:00:00Z",
      inLanguage: "en",
      articleSection: "E-commerce",
      author: [{ "@type": "Person", name: "Anna Kowalska", jobTitle: "Editor in Chief" }],
      url: `${SITE_URL}/blog/erp-integration`,
    });
    expect(faq).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [{ name: "How long?", acceptedAnswer: { "@type": "Answer", text: "A week." } }],
    });
    expect(trail).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        { position: 1, name: "Blog", item: `${SITE_URL}/blog` },
        { position: 2, name: "ERP integration", item: `${SITE_URL}/blog/erp-integration` },
      ],
    });
  });

  it("JSON-LD: an author links their page", () => {
    const [posting] = build_blog_post_jsonld(POST, CTX, []);
    expect(posting.author).toEqual([
      { "@type": "Person", name: "Anna Kowalska", jobTitle: "Editor in Chief", url: `${SITE_URL}/blog/authors/anna-kowalska` },
    ]);
  });

  it("JSON-LD: no FAQPage without a FAQ", () => {
    const graph = build_blog_post_jsonld({ ...POST, faq: null }, CTX, []);
    expect(graph.map((node) => node["@type"])).toEqual(["BlogPosting", "BreadcrumbList"]);
  });
});

describe("blog list and author SEO", () => {
  const AUTHOR = {
    name: "Anna Kowalska",
    slug: "anna-kowalska",
    role: "Editor in Chief",
    bio: "Senior editor",
    photo: null,
    links: [{ url: "https://linkedin.com/in/anna", label: "linkedin.com" }],
  };

  it("list JSON-LD: the Blog of the page's posts at the list's own address", () => {
    const card = { slug: "erp", language: "en", title: "ERP", excerpt: "", cover: null, authors: [], published_at: null };
    expect(build_blog_list_jsonld([card], CTX, { name: "Blog", category: "news", page: 2 })).toEqual({
      "@context": "https://schema.org",
      "@type": "Blog",
      name: "Blog",
      url: `${SITE_URL}/blog?category_url_key=news&page=2`,
      blogPost: [{ "@type": "BlogPosting", headline: "ERP", url: `${SITE_URL}/blog/erp` }],
    });
  });

  it("author metadata: a profile with the bio as description", () => {
    const meta = build_blog_author_metadata(AUTHOR, { country: "pl" });
    expect(meta.alternates?.canonical).toBe("/pl/blog/authors/anna-kowalska");
    expect(meta.description).toBe("Senior editor");
    expect(meta.openGraph).toMatchObject({ type: "profile", title: "Anna Kowalska", images: DEFAULT_OG_IMAGES });
  });

  it("author JSON-LD: ProfilePage of the Person with their links, then the breadcrumbs", () => {
    const [profile, trail] = build_blog_author_jsonld(AUTHOR, CTX, [{ name: "Blog", path: "/blog" }]);
    expect(profile).toMatchObject({
      "@type": "ProfilePage",
      mainEntity: { "@type": "Person", name: "Anna Kowalska", sameAs: ["https://linkedin.com/in/anna"] },
    });
    expect(trail).toMatchObject({ "@type": "BreadcrumbList" });
  });
});

describe("organization SEO", () => {
  it("home JSON-LD: the shop's Organization from the config, the logo only when BRAND has one", () => {
    const logo = brand_url("LOGO");
    expect(build_organization_jsonld({})).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      ...(logo && { logo: `${SITE_URL}${logo}` }),
    });
  });

  it("without JSON_LD settings: no WebSite, no alternateName, no sameAs", () => {
    expect(build_website_jsonld({})).toBeUndefined();
    expect(build_organization_jsonld({})).not.toHaveProperty("alternateName");
    expect(build_organization_jsonld({})).not.toHaveProperty("sameAs");
  });

  it("WebSite JSON-LD: the name and the home URL, no search action", () => {
    const node = build_website_jsonld({ WEBSITE: true });
    expect(node).toEqual({ "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/` });
    expect(node).not.toHaveProperty("potentialAction");
  });

  it("WebSite is off for anything but the boolean true", () => {
    expect(build_website_jsonld({ WEBSITE: "true" })).toBeUndefined();
    expect(build_website_jsonld({ WEBSITE: 1 })).toBeUndefined();
    expect(build_website_jsonld({ WEBSITE: false })).toBeUndefined();
  });

  it("alternate names: only valid ones, in order, in the WebSite and the Organization", () => {
    const settings = { WEBSITE: true, ALTERNATE_NAMES: ["  ", "Second", SITE_NAME, "First", "Second", 7, null] };
    expect(build_website_jsonld(settings)).toMatchObject({ alternateName: ["Second", "First"] });
    expect(build_organization_jsonld(settings)).toMatchObject({ alternateName: ["Second", "First"] });
    expect(build_website_jsonld({ WEBSITE: true, ALTERNATE_NAMES: [SITE_NAME] })).not.toHaveProperty("alternateName");
    expect(text_list("not a list")).toBeUndefined();
  });

  it("sameAs of the Organization: only absolute https URLs, never on the WebSite", () => {
    const settings = {
      WEBSITE: true,
      SAME_AS: ["https://example.com/a", "http://example.com/b", "javascript:alert(1)", "/relative", 5, "https://example.com/a"],
    };
    expect(build_organization_jsonld(settings)).toMatchObject({ sameAs: ["https://example.com/a"] });
    expect(build_website_jsonld(settings)).not.toHaveProperty("sameAs");
    expect(https_urls(["http://example.com"])).toBeUndefined();
    expect(build_organization_jsonld({ SAME_AS: ["http://example.com"] })).not.toHaveProperty("sameAs");
  });

  it("sameAs drops malformed https text that the URL parser would repair", () => {
    const malformed = [
      "https:example.com/c",
      "https:/example.com",
      "https:////example.com",
      "https:\\\\example.com",
      "https://example.com\\x",
      "https://example.com/a b",
      "https://example.com/a\nb",
      "https://",
      "https://example.com:99999/",
    ];
    expect(https_urls([...malformed, "HTTPS://Example.com/x?y=1#z"])).toEqual(["HTTPS://Example.com/x?y=1#z"]);
    expect(https_urls(malformed)).toBeUndefined();
  });

  it("the default share image is the configured file, else the generated one", () => {
    const file = brand_url("OG_IMAGE");
    expect(DEFAULT_OG_IMAGES).toEqual([file ?? "/og-image.png"]);
  });
});

describe("SEO fields set in the CMS", () => {
  const LANGUAGES = { en: "/product/office-chair" };
  const product = (extra: object) => build_product_metadata({ ...PRODUCT, ...extra }, { ...CTX, languages: LANGUAGES });
  const category = (extra: object, page?: number) =>
    build_catalog_metadata({ ...CATEGORY, noindex: false, ...extra }, { ...CTX, languages: LANGUAGES, page });

  it("a product with `noindex` says so; one without the field or with `false` has no robots", () => {
    expect(product({ noindex: true }).robots).toEqual({ index: false, follow: true });
    expect(product({ noindex: false }).robots).toBeUndefined();
    expect(product({}).robots).toBeUndefined();
  });

  it("a canonical elsewhere replaces the page's own and drops its hreflang", () => {
    const meta = product({ canonical_url: "https://other.test/chair" });
    expect(meta.alternates).toEqual({ canonical: "https://other.test/chair", languages: undefined });
    expect(product({ canonical_url: "/product/chair" }).alternates?.canonical).toBe(`${SITE_URL}/product/chair`);
  });

  it.each([null, "", "chair", "//other.test/chair", "javascript:alert(1)", "http://", `${SITE_URL}/product/office-chair/#top`])(
    "a canonical of %j leaves the page naming itself",
    (canonical_url) => {
      expect(product({ canonical_url }).alternates).toEqual({ canonical: "/product/office-chair", languages: LANGUAGES });
    },
  );

  it("page 2 of a category names itself, whatever canonical the category has", () => {
    const canonical_url = "https://other.test/toys";
    expect(category({ canonical_url }).alternates?.canonical).toBe(canonical_url);
    expect(category({ canonical_url }, 2).alternates?.canonical).toBe("/catalog/office-toys?page=2");
  });

  it("a product's share image is the CMS one, else its picture", () => {
    expect(product({ og_image_url: "/media/share.jpg" }).openGraph?.images).toEqual([resolve_media_url("/media/share.jpg")]);
    expect(product({ og_image_url: null }).openGraph?.images).toEqual([resolve_media_url("/media/chair.png")]);
  });

  it("the sitemap leaves out what the page gives up: `noindex` or a canonical elsewhere", () => {
    for (const kind of ["product", "catalog"] as const) {
      const self = `/${kind}/x`;
      expect(sitemap_unlisted({}, kind, self)).toBe(false);
      expect(sitemap_unlisted({ noindex: true }, kind, self)).toBe(true);
      expect(sitemap_unlisted({ canonical_url: "https://other.test/x" }, kind, self)).toBe(true);
      expect(sitemap_unlisted({ canonical_url: `${SITE_URL}${self}/` }, kind, self)).toBe(false);
    }
  });

  it("a CMS page is hidden only by the switch's own values", () => {
    expect(cms_page_robots({ index: "No-index", follow: "No-follow" })).toEqual({ noindex: true, nofollow: true });
    for (const meta of [undefined, {}, { index: "Index", follow: "Follow" }, { index: "" }]) {
      expect(build_cms_page_metadata(meta, "/about").robots).toBeUndefined();
    }
  });

  it("a CMS page shares its own title and picture, the site's picture when it has none", () => {
    const meta = build_cms_page_metadata({ title: "About", og_title: "About us", og_image: "/media/about.jpg" }, "/about");
    expect(meta.openGraph).toMatchObject({ url: "/about", title: "About us", images: [resolve_media_url("/media/about.jpg")] });
    expect(meta.twitter).toMatchObject({ title: "About us", images: [resolve_media_url("/media/about.jpg")] });
    expect(build_cms_page_metadata({ title: "About", og_image: "" }, "/about").openGraph?.images).toEqual(DEFAULT_OG_IMAGES);
  });
});
