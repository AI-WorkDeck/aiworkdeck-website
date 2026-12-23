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
  hosts: { cloudBackend: string; downloads?: string; feedbackIngest?: string };
  filing?: { icp?: string; publicSecurity?: string };
  legal: { forum: ZhEn; governingLaw: ZhEn; termsEffective: string; privacyEffective: string };
}

export interface Brand {
  id: string;
  isDefault: boolean;
  name: { full: string; short: string; ascii: string };
  /** The product name in the languages where it differs from name.full; by URL code. */
  names: Record<string, string | undefined>;
  /** The words next to the logo in the header, by URL code; none in the default brand, which has them in the dictionaries. */
  besideLogo: Record<string, string | undefined>;
  company: {
    legalName: ZhEn;
    shortName: ZhEn;
    registrationNo: string;
    registrationLabel: ZhEn;
    registeredAddress: ZhEn;
    incorporatedOn?: string;
    registrationAuthority: ZhEn;
    legalRepresentative: ZhEn;
  };
  contact: { supportEmail: string };
  sites: { default: 'cn' | 'intl'; cn?: BrandSite; intl?: BrandSite };
  ids: {
    dataDirName: string;
    desktop: { artifactBaseName: string };
    android?: { applicationIdIntl?: string; applicationIdCn?: string };
    miniprogram?: { appId?: string };
  };
  sms?: { signName?: string; templateCode?: string };
  source?: { url: string };
  links?: Record<string, string | undefined>;
  releasesRepo?: string;
  features: { marketingContent?: 'default' | 'none'; donations?: boolean; openSourceCards?: boolean };
  mailColour: string;
  webEditor: boolean;
  /** URL codes of the languages the brand offers. */
  locales: string[];
}

export const brand = generated as unknown as Brand;

/** Where users write for help, on every site. */
export const SUPPORT_EMAIL = brand.contact.supportEmail;

/** The public source repository; empty when the brand names none, and then nothing links to it. */
export const REPO_URL = brand.source?.url ?? '';

/** owner/name of the GitHub repository whose releases carry the installers; undefined when there is none. */
export const RELEASES_REPO: string | undefined = brand.releasesRepo;

/** The product name in a language. */
export const brandName = (lang: string): string => brand.names[lang] ?? brand.name.full;

/** The product name for HTTP headers, which take ASCII only. */
export const brandHeaderName = /^[\x20-\x7e]+$/.test(brand.name.full) ? brand.name.full : brand.name.ascii;
