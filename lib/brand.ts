// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The brand this build is made for. The values come from the brand folder (brand/README.md in the main repo):
 * `npm run brand` writes them to brand.generated.json. Do not write a product name, company or host of ours in code;
 * read it from here.
 */
import generated from './brand.generated.json';

export interface ZhEn { zh: string; en: string; 'zh-Hant'?: string }

export interface BrandSite {
  enabled: boolean;
  displayName: ZhEn;
  contactEmail: string;
  web: {
    origin: string;
    aliases?: string[];
    /** Further domains served by the same process, each with its own contact address. */
    altHosts?: { origin: string; aliases?: string[]; contactEmail?: string }[];
  };
  hosts: { cloudBackend: string };
  filing: { icp?: string; publicSecurity?: string };
  legal: { forum: ZhEn; governingLaw: ZhEn; termsEffective: string; privacyEffective: string };
}

export interface Brand {
  id: string;
  isDefault: boolean;
  name: { full: string; short: string; ascii: string };
  company: {
    legalName: ZhEn;
    registrationNo: string;
    registrationLabel: ZhEn;
    registeredAddress: ZhEn;
    incorporatedOn?: string;
    registrationAuthority: ZhEn;
    legalRepresentative: ZhEn;
  };
  contact: { supportEmail: string };
  sites: { default: 'cn' | 'intl'; cn?: BrandSite; intl?: BrandSite };
}

export const brand = generated as unknown as Brand;
