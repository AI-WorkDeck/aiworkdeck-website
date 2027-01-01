// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Region verdict of an account request (rule in lib/platform-ai/ai-region.ts).
 *
 * A device that asks for itself is judged by its own address. Our app server also asks for people (phone, Office
 * add-ins); it states their country in `X-AWD-Person-Country`: one code, or several separated by commas. Then a family
 * is allowed only if the observed address allows it AND every stated country is on its list; a missing, empty or
 * malformed statement allows nothing. A statement can only narrow the verdict, so nothing is gained by sending one.
 * Nothing here is stored or logged.
 */
import { bearerIsAppServerKey } from '@/lib/api-keys';
import { runtimeTokenKeyId } from './auth';
import { aiRegion, CLOSED_FAMILIES, countryAllowed, type AiRegion, type ClosedFamily } from './ai-region';

type Env = Record<string, string | undefined>;

export const PERSON_COUNTRY_HEADER = 'x-awd-person-country';

/** Stated countries, or null when there is no usable statement. */
function statedCountries(headers: Pick<Headers, 'get'>): string[] | null {
    const codes = (headers.get(PERSON_COUNTRY_HEADER) ?? '').split(',').map(c => c.trim());
    return codes.length <= 32 && codes.every(c => /^[A-Z]{2}$/.test(c)) ? codes : null;
}

/** Verdict for a request that is always made for a person. */
export function personRegion(headers: Pick<Headers, 'get'>, env: Env = process.env, now = new Date()): AiRegion {
    const seen = aiRegion(headers, env, now);
    const stated = statedCountries(headers);
    const closedWeight = Object.fromEntries(CLOSED_FAMILIES.map(f =>
        [f, seen.closedWeight[f] && !!stated && stated.every(c => countryAllowed(f, c))])) as Record<ClosedFamily, boolean>;
    // the account routing reads `country`: one that is on no list wins over the others
    const country = !stated || !seen.country ? null
        : [seen.country, ...stated].find(c => !CLOSED_FAMILIES.some(f => countryAllowed(f, c))) ?? stated[0];
    return { ...seen, country, closedWeight };
}

/** Verdict for any account request: made by a device for itself, or by our app server for a person. */
export function requestRegion(request: Pick<Request, 'headers'>, env: Env = process.env, now = new Date()): AiRegion {
    const authorization = request.headers.get('authorization') ?? '';
    const forPerson = request.headers.get(PERSON_COUNTRY_HEADER) !== null
        || bearerIsAppServerKey(authorization, runtimeTokenKeyId(authorization));
    return forPerson ? personRegion(request.headers, env, now) : aiRegion(request.headers, env, now);
}
