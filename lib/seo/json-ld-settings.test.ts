// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { afterEach, describe, expect, it, vi } from "vitest";

// Loads the SEO builders against an app.config.json that has the given `JSON_LD` key, or none at all.
async function load_builders(json_ld?: unknown) {
  vi.resetModules();
  vi.doMock("@/_CONFIG/app.config.json", async () => {
    const actual = await vi.importActual<{ default: Record<string, unknown> }>("@/_CONFIG/app.config.json");
    const config = { ...actual.default };
    delete config.JSON_LD;
    return { ...actual, default: json_ld === undefined ? config : { ...config, JSON_LD: json_ld } };
  });
  return import("./build");
}

afterEach(() => vi.doUnmock("@/_CONFIG/app.config.json"));

describe("JSON_LD settings of app.config.json", () => {
  it.each([
    ["no key", undefined],
    ["null", null],
    ["an empty block", {}],
  ])("%s: the home page gets no WebSite and the Organization no extra fields", async (_label, value) => {
    const { build_website_jsonld, build_organization_jsonld } = await load_builders(value);
    expect(build_website_jsonld()).toBeUndefined();
    expect(build_organization_jsonld()).not.toHaveProperty("alternateName");
    expect(build_organization_jsonld()).not.toHaveProperty("sameAs");
  });

  it("the key reaches the builders", async () => {
    const { build_website_jsonld, build_organization_jsonld } = await load_builders({
      WEBSITE: true,
      ALTERNATE_NAMES: ["Short name"],
      SAME_AS: ["https://example.com/profile"],
    });
    expect(build_website_jsonld()).toMatchObject({ "@type": "WebSite", alternateName: ["Short name"] });
    expect(build_organization_jsonld()).toMatchObject({
      alternateName: ["Short name"],
      sameAs: ["https://example.com/profile"],
    });
  });
});
