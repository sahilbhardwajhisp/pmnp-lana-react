/**
 * Nutrition Status dashboard — DHIS2 API call script.
 *
 * One file per dashboard (see API/demographic-socio-economic.js for the
 * shared conventions: server-side module, credentials from .env, retry
 * against the flaky gateway, ouMode=THIS_AND_DESCENDANTS scoping).
 *
 * The source analytics queries supplied for this dashboard contain 10 count
 * data elements and 8 prevalence indicators. The count data elements provide
 * the v1/v2 case totals and OPT+ coverage; the indicators provide the reported
 * percentages plus numerator/denominator metadata. The route keeps the app's
 * selected year and geography behavior: it replaces USER_ORGUNIT with the
 * resolved org unit and rolls up its descendants server-side.
 * Existing values keys are v1; their V2-suffixed counterparts are OPT+ v2.
 * Source count UIDs: GYUzBjNGbdJ, Xeh0z8r2ow8, prlKNHhZ1yb, SV1eFesKEYT,
 * kD4M0W876FE, Nru5jM59i7I, aQDhZCgclug, iMZSmZ0u8RP, and the two OPT+
 * coverage elements fphU0NAtkgR.QWSbexgK5gJ / fphU0NAtkgR.YgjEkEuZgdy.
 * Source percentage UIDs: J8JZw8I6x9K, TuNwUX14NFy, ZS4DNYsjHoR,
 * kO5bMUukcGC, zsDpL8uRYec, Qukygje8jIQ, PJRuLRVX1K0, FiGx9kWLcNh.
 *
 * Route: GET /api/dhis2/nutrition-status[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
 * Response:
 *   { source: 'dhis2', period: '2026'|null, ou: { name, scope }, values: {...} }
 *   When `period` is null / `values` is empty the dashboard shows its
 *   empty state (Nutrition Status renders DHIS2 only, no ODK fallback).
 */

import { Buffer } from 'node:buffer';
import { regionOuByCode } from './geo-mapping.js';

const NATIONAL_OU = { id: 'DcGhhRsspFX', name: 'Philippines' };
const LEVELS = { region: 2, province: 3, municipality: 4 };

// dx UID -> dashboard field.
// The supplied count URL has 10 data elements: four current case totals and
// coverage, plus the equivalent v2 fields. The source URL does not force an
// aggregationType, so the server uses each item's configured DHIS2 aggregation.
const COUNT_FIELDS = {
    'fphU0NAtkgR.QWSbexgK5gJ': 'optCount',       // OPT Coverage (v1)
    'fphU0NAtkgR.YgjEkEuZgdy': 'optCountV2',     // OPT Coverage (v2)
    GYUzBjNGbdJ: 'stunted',                       // Stunted (v1)
    Xeh0z8r2ow8: 'wasted',                        // Wasted (v1)
    prlKNHhZ1yb: 'underweight',                   // Underweight (v1)
    SV1eFesKEYT: 'overweight',                    // Overweight/Obese (v1)
    kD4M0W876FE: 'stuntedV2',                     // Stunted (v2)
    Nru5jM59i7I: 'wastedV2',                      // Wasted (v2)
    aQDhZCgclug: 'underweightV2',                 // Underweight (v2)
    iMZSmZ0u8RP: 'overweightV2',                  // Overweight/Obese (v2)
};

// DHIS2 indicator UID -> case-count field, reported percentage field,
// version-specific coverage field. The supplied percentage URL contains four
// v1 indicators and four v2 indicators.
const INDICATORS = {
    J8JZw8I6x9K: ['stunted', 'pctStunting', 'optCount'],
    TuNwUX14NFy: ['wasted', 'pctWasting', 'optCount'],
    ZS4DNYsjHoR: ['underweight', 'pctUnderweight', 'optCount'],
    kO5bMUukcGC: ['overweight', 'pctOverweight', 'optCount'],
    zsDpL8uRYec: ['stuntedV2', 'pctStuntingV2', 'optCountV2'],
    Qukygje8jIQ: ['wastedV2', 'pctWastingV2', 'optCountV2'],
    PJRuLRVX1K0: ['underweightV2', 'pctUnderweightV2', 'optCountV2'],
    FiGx9kWLcNh: ['overweightV2', 'pctOverweightV2', 'optCountV2'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildQuery(baseUrl, fields, ou, period, aggregationType) {
    const q = new URLSearchParams({
        dimension: 'dx:' + Object.keys(fields).join(';'), filter: 'ou:' + ou,
        ouMode: 'THIS_AND_DESCENDANTS', showHierarchy: 'false', hierarchyMeta: 'false',
        includeMetadataDetails: 'true', includeNumDen: 'true', skipRounding: 'false',
        completedOnly: 'false', outputIdScheme: 'UID',
    });
    q.append('dimension', 'pe:' + period);
    if (aggregationType) q.set('aggregationType', aggregationType);
    return `${baseUrl}/analytics.json?${q}`;
}

function numberOrNull(raw) {
    if (typeof raw !== 'number' && !(typeof raw === 'string' && raw.trim())) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

function nutritionValues(results, selectedPeriod, ou, currentYear) {
    const values = {};
    const denominators = { optCount: new Set(), optCountV2: new Set() };
    const matchesPeriod = value => value === selectedPeriod || (
        selectedPeriod === String(currentYear) && value === 'THIS_YEAR'
    );

    for (const { headers, rows } of results) {
        const col = Object.fromEntries(headers.map(({ name }, i) => [name, i]));
        if (['dx', 'pe', 'value'].some(key => col[key] == null)) throw new Error('Missing DHIS2 analytics columns');
        for (const row of rows) {
            if (!matchesPeriod(row[col.pe]) || (col.ou != null && row[col.ou] !== ou)) continue;
            const dx = row[col.dx];
            const value = numberOrNull(row[col.value]);
            if (Object.hasOwn(COUNT_FIELDS, dx)) {
                if (value != null) values[COUNT_FIELDS[dx]] = value;
            } else if (Object.hasOwn(INDICATORS, dx)) {
                const [count, pct, coverage] = INDICATORS[dx];
                const num = numberOrNull(row[col.numerator]);
                const den = numberOrNull(row[col.denominator]);
                if (value != null) values[pct] = value;
                // Prefer the dedicated count query. Indicator numerators remain
                // a fallback for scopes where that data element is not reported.
                if (num != null && values[count] == null) values[count] = num;
                if (den != null) denominators[coverage].add(den);
            }
        }
    }
    // The four indicators describe the same cohort; never sum or pick between
    // conflicting denominators. Prefer the dedicated count query when present.
    for (const [key, reported] of Object.entries(denominators)) {
        if (values[key] == null && reported.size === 1) values[key] = [...reported][0];
        else if (values[key] == null && reported.size > 1) delete values[key];
    }
    return values;
}

export async function serveNutritionStatus(req, res, config) {
    const send = (status, body) => {
        res.writeHead(status, {
            'Content-Type': 'application/json',
            'Cache-Control': status === 200 ? 'private, max-age=60' : 'no-store',
        });
        res.end(JSON.stringify(body));
    };

    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return send(405, { error: 'GET required' });
    }

    const params = new URL(req.url, 'http://localhost').searchParams;
    const year = params.get('year');
    const currentYear = new Date().getFullYear();
    const period = year !== null ? year : 'THIS_YEAR';
    const validYear = year === null || (/^\d{4}$/.test(year) && +year >= 2022 && +year <= currentYear);

    const scope = params.get('scope') || '';
    const code = params.get('code') || '';
    const validScope = Object.hasOwn(LEVELS, scope) && /^\d{9,10}$/.test(code);

    if (!validYear || (scope && !validScope)) {
        return send(400, { error: 'Invalid reporting year or PSGC filter' });
    }
    if (!config.DHIS2_BASE_URL || !config.DHIS2_USERNAME || !config.DHIS2_PASSWORD) {
        return send(503, { error: 'DHIS2 is not configured' });
    }

    const baseUrl = config.DHIS2_BASE_URL.replace(/\/+$/, '');
    const auth = `Basic ${Buffer.from(`${config.DHIS2_USERNAME}:${config.DHIS2_PASSWORD}`).toString('base64')}`;
    const headers = { Authorization: auth, Accept: 'application/json' };

    // The DHIS2 gateway occasionally 409s on relative periods (backend
    // round-robin); short backoff retries fix it.
    async function readJson(url, { attempts = 5 } = {}) {
        let last;
        for (let i = 0; i < attempts; i++) {
            try {
                const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
                const text = await response.text();
                if (response.ok) return JSON.parse(text);
                last = new Error(`DHIS2 ${url.split('?')[0].replace(baseUrl, '')} -> HTTP ${response.status}`);
            } catch (e) {
                last = e;
            }
            if (i < attempts - 1) await sleep(1000 * (i + 1));
        }
        throw last;
    }

    async function resolveOu() {
        if (!scope) return { ...NATIONAL_OU, scope: 'national' };
        if (scope === 'region') return regionOuByCode(code);
        const level = LEVELS[scope];
        const codes = [...new Set([code.padStart(10, '0'), String(Number(code))])];
        const q = new URLSearchParams({
            level: String(level),
            filter: `code:in:[${codes.join(',')}]`,
            fields: 'id,name',
            paging: 'false',
        });
        const { organisationUnits } = await readJson(`${baseUrl}/organisationUnits.json?${q}`);
        const ou = organisationUnits[0];
        if (!ou) return null;
        return { id: ou.id, name: ou.name, scope };
    }

    try {
        const ou = await resolveOu();
        if (!ou) {
            return send(200, { source: 'dhis2', period: null, ou: null, values: {} });
        }

        const results = await Promise.all([
            readJson(buildQuery(baseUrl, COUNT_FIELDS, ou.id, period, 'SUM')),
            readJson(buildQuery(baseUrl, INDICATORS, ou.id, period)),
        ]);
        const yearLabel = year ?? String(currentYear);
        const values = nutritionValues(results, yearLabel, ou.id, currentYear);
        return send(200, { source: 'dhis2', period: Object.keys(values).length ? yearLabel : null, ou, values });
    } catch (err) {
        console.warn('[DHIS2] nutrition-status unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
