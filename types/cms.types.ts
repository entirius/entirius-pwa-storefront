// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { ComponentType } from "react";

// What the renderer gives every CMS component; the block's own fields come on top, and each
// component declares the ones it reads.
export interface CmsSectionBaseProps {
  id?: string;
  children?: React.ReactNode;
  // The parent section's `width`, handed to its tiles.
  section_width?: string;
}

// A section or tile as the CMS editor saves it: JSON whose fields depend on `core_type`.
export interface CmsSectionData {
  core_type: string;
  id?: string;
  // Section layout option, see cms-width.ts.
  width?: string;
  // Look option from the editor (sections: variant 1-4); missing = the default look.
  variant?: number;
  [key: string]: unknown;
}

export interface CmsDocumentContent {
  sections: Record<string, CmsSectionData>;
  tiles: Record<string, CmsSectionData>;
  sections_order: string[];
  tiles_order: Record<string, string[]>;
  document_configs?: Record<string, unknown>;
}

// A picture block as the CMS editor saves it (`images_set`): a desktop and a mobile upload, each a backend
// `/media/...` path with its size (often null) and alt text.
export interface CmsImageSetVariant {
  image: string;
  width: number | null;
  height: number | null;
  meta?: { alt: string | null; fileName: string };
}

export interface CmsImagesSet {
  mobile?: CmsImageSetVariant;
  desktop?: CmsImageSetVariant;
}

// The SEO fields of a page (CMS meta-kit). `index` / `follow` hold "Index" / "No-index" and "Follow" / "No-follow";
// `og_image` is an image address, absolute or a path on the API host.
export interface CmsPageMeta {
  title?: string;
  description?: string;
  og_title?: string;
  og_description?: string;
  og_image?: string;
  index?: string;
  follow?: string;
}

// A published contentdb page, as the static-page endpoint returns it.
export interface CmsPage {
  name?: string;
  language: string;
  routes: string[];
  meta?: CmsPageMeta;
  content: CmsDocumentContent;
}

export type CmsSectionComponent = ComponentType<CmsSectionBaseProps>;
