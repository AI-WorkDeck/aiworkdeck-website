// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Closed-weight model region rule (item 302, approved by the GM 2026-12-17).
 *
 * A closed-weight family (Anthropic, OpenAI, Google, including OpenRouter `~` aliases) is offered only if both hold:
 *   (a) the server-side switch says our platform account may use that family (`AI_CLOSED_WEIGHT_FAMILIES`,
 *       comma list; default empty = all off);
 *   (b) the user's country, as observed by the server, is on that family's supported-country list.
 * CN, HK, MO and an unknown country are never on a list. When unsure, deny.
 *
 * The country comes only from a CDN/proxy country header. The site has no CDN in front of nginx today, so any such
 * header reaching the app could be written by the client. A header is therefore trusted only when the deployment
 * names it in `AI_REGION_COUNTRY_HEADERS` (and the proxy overwrites it on every request). Default: none trusted,
 * so the country is unknown and closed-weight models are denied. Nothing here is stored or logged.
 */
import { GEO_COUNTRY_HEADERS } from '@/i18n-config';

type Env = Record<string, string | undefined>;

export const CLOSED_FAMILIES = ['anthropic', 'openai', 'google'] as const;
export type ClosedFamily = typeof CLOSED_FAMILIES[number];

const FAMILY_PREFIX: Record<ClosedFamily, string> = { anthropic: 'anthropic/', openai: 'openai/', google: 'google/' };

/** Never on any list, whatever a provider page says. */
export const NEVER_COUNTRIES: ReadonlySet<string> = new Set(['CN', 'HK', 'MO']);

const list = (codes: string) => codes.split(/[,\s]+/).filter(Boolean);

/**
 * Supported-country lists, one per family. Source of truth; the desktop backend ships a copy as its offline default
 * (backend application.yml `ai.region.countries`), keep the two in step.
 * UA is left out of all three: each provider supports only part of Ukraine and a country header cannot tell which.
 */
export const SUPPORTED_COUNTRIES: Record<ClosedFamily, ReadonlySet<string>> = {
    // https://www.anthropic.com/supported-countries (fetched 2026-12-17, page "Effective Nov 12, 2026")
    anthropic: new Set(list(`AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD
        CL CO KM CG CD CR CI HR CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN
        HU IS IN ID IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC
        MN ME MA MZ NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RW KN LC VC WS SM ST SA SN RS SC
        SL SG SK SI SO SB ZA KR SS ES LK SD SR SE CH TW TJ TZ TH TL TG TO TT TN TR TM TV UG AE GB US UY UZ VU VA VN ZM ZW`)),
    // https://developers.openai.com/api/docs/supported-countries (fetched 2026-12-17; no date on page;
    // platform.openai.com/docs/supported-countries redirects there)
    openai: new Set(list(`AL DZ AF AX AD AO AG AR AM AW AU AT AZ BS BH BD BB BE BZ BM BJ BT BO BA BW BR BN BG BF BI CV KH CM
        CA KY CF TD CL CO KM CG CD CR CI HR CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FO FJ FI FR GF PF TF GA GM GE DE GH GR
        GD GL GT GP GN GW GY HT VA HN HU IS IN ID IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV
        ML MT MH MQ MR MU YT MX FM MD MC MN ME MA MZ MM NA NR NP NL NC NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA
        RE RO RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SR SE CH SD SJ TW TJ TZ TH TL TG
        TO TT TN TR TM TV UG AE GB US UY UZ VU VN WF YE ZM ZW`)),
    // https://aistudio.google.com/docs/available-regions (fetched 2026-12-17; no date on page;
    // ai.google.dev/gemini-api/docs/available-regions redirects there). XK is a user-assigned code.
    google: new Set(list(`AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BE BZ BJ BM BT BO BA BW BR IO VG BN BG BF BI
        CV KH CM CA BQ KY CF TD CL CX CC CO KM CK CR CI HR CW CZ CD DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF GA
        GM GE DE GH GI GR GL GD GU GT GG GN GW GY HT HM HN HU IS IN ID IQ IE IM IL IT JM JP JE JO KZ KE KI XK KW KG LA LV LB
        LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MS MA MZ NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM
        PK PW PS PA PG PY PE PH PN PL PT PR QA CY CG RO RW RE BL SH KN LC PM VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA GS
        KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TK TO TT TN TM TC TV TR UG AE GB US UM UY VI UZ VU VA VE VN WF EH YE ZM
        ZW AX`)),
};

/** Closed-weight family of a model id (`~` latest-aliases included), or null for open-weight models. */
export function closedFamilyOf(modelId: unknown): ClosedFamily | null {
    if (typeof modelId !== 'string') return null;
    const id = modelId.trim().toLowerCase().replace(/^~+/, '');
    return CLOSED_FAMILIES.find(f => id.startsWith(FAMILY_PREFIX[f])) ?? null;
}

/** Server-side account switches (a). Default: all off. */
export function enabledFamilies(env: Env = process.env): Record<ClosedFamily, boolean> {
    const on = new Set(list(env.AI_CLOSED_WEIGHT_FAMILIES ?? '').map(s => s.toLowerCase()));
    return { anthropic: on.has('anthropic'), openai: on.has('openai'), google: on.has('google') };
}

/** Country from the trusted header only (see the file comment); null when none is configured or present. */
export function observedCountry(headers: Pick<Headers, 'get'>, env: Env = process.env): string | null {
    const known = new Set<string>(GEO_COUNTRY_HEADERS);
    const trusted = list(env.AI_REGION_COUNTRY_HEADERS ?? '').map(s => s.toLowerCase()).filter(h => known.has(h));
    for (const name of trusted) {
        const code = headers.get(name)?.trim().toUpperCase();
        if (code && /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') return code;
    }
    return null;
}

export function countryAllowed(family: ClosedFamily, country: string | null): boolean {
    return !!country && !NEVER_COUNTRIES.has(country) && SUPPORTED_COUNTRIES[family].has(country);
}

export interface AiRegion {
    country: string | null;
    /** Final verdict per family: switch on AND country on the list. */
    closedWeight: Record<ClosedFamily, boolean>;
    /** The account switches (a), so the desktop can tell "hidden for region reasons" from "switched off". */
    familiesEnabled: Record<ClosedFamily, boolean>;
    checkedAt: string;
}

export function aiRegion(headers: Pick<Headers, 'get'>, env: Env = process.env, now = new Date()): AiRegion {
    const country = observedCountry(headers, env);
    const enabled = enabledFamilies(env);
    const closedWeight = Object.fromEntries(CLOSED_FAMILIES.map(f => [f, enabled[f] && countryAllowed(f, country)])) as Record<ClosedFamily, boolean>;
    return { country, closedWeight, familiesEnabled: enabled, checkedAt: now.toISOString() };
}

/** Open-weight models always pass; closed-weight ones only when the region verdict allows their family. */
export function modelAllowed(modelId: unknown, region: AiRegion): boolean {
    const family = closedFamilyOf(modelId);
    return family === null || region.closedWeight[family];
}
