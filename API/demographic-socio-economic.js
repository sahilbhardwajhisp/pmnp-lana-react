/**
 * Demographic & Socioeconomic dashboard — DHIS2 API call script.
 *
 * One file per dashboard. This module owns ALL the DHIS2 fetching for the
 * "Demographic & Socioeconomic" dashboard and exposes a single, self-contained
 * JSON route that the React app calls. No other dashboard touches this file.
 *
 * It runs server-side (imported by proxy.js and vite.config.js). The DHIS2
 * credentials live in .env and never reach the browser.
 *
 * How it works
 * 1. Resolve the requested scope (national / region / province / municipality)
 *    to a single DHIS2 org unit. National = the root "Philippines" unit.
 * 2. Fire three analytics.json calls in parallel, each with
 *    `ouMode=THIS_AND_DESCENDANTS` so DHIS2 aggregates the whole subtree for us
 *    (an LGU that has not reported simply contributes nothing):
 *       - aggregationType=SUM     -> count-type program data elements
 *       - aggregationType=AVERAGE -> the precomputed percentage/rate indicators
 *       - aggregationType=COUNT   -> the income program-indicator submissions
 * 3. Merge the rows into a flat `values` map keyed by dashboard field name.
 *
 * The two source URLs the dashboard is based on (COUNT aggregation returns the
 * number of reporting LGUs, e.g. "5"; we therefore use SUM/AVERAGE/COUNT per
 * item instead so the figures are real):
 *   Count : dimension=dx:<24 PDE + income PIND + indicator UIDs>&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *   Percent: dimension=dx:<indicator UIDs>&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *
 * Route: GET /api/dhis2/demographic-socio-economic[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
 * Response:
 *   { source: 'dhis2', period: '2026'|null, ou: { name, scope }, values: {...} }
 *   when `period` is null / `values` is empty, the dashboard should show its
 *   empty state (there is no ODK fallback for this dashboard).
 */

import { Buffer } from 'node:buffer';
import { regionOuByCode } from './geo-mapping.js';

const NATIONAL_OU = { id: 'DcGhhRsspFX', name: 'Philippines' };
const LEVELS = { region: 2, province: 3, municipality: 4 };

// dx UID -> dashboard field. Split into the three aggregation groups so each
// item is fetched with the aggregation that yields a meaningful figure.
const SUM_FIELDS = {
    'fphU0NAtkgR.d6zc8wIlQsC': 'totalPop',     // Actual Population
    'fphU0NAtkgR.xbtRzC2dbDU': 'totalHH',      // Estimated Households
    'fphU0NAtkgR.pRPqk0ZlofS': 'totalBrgys',   // Number of Barangays
    'fphU0NAtkgR.FRfBfXX6SKY': 'pop059',       // 0–59 Months Old
    'fphU0NAtkgR.jcEG7nAT8EB': 'popPLW',       // Pregnant & Lactating Women
    'fphU0NAtkgR.GibFmwkDHrj': 'popIP',        // Indigenous Population
    'fphU0NAtkgR.MDbONMILfTn': 'popWRA',       // Women of Reproductive Age
    'fphU0NAtkgR.t2pzjoYUYMb': 'rhuCount',     // Main Health Center / RHU
    'fphU0NAtkgR.UhGgLzoEsBu': 'bhsCount',     // Barangay Health Stations
    'fphU0NAtkgR.OA7eKB35yKb': 'phlCount',     // PhilHealth Accredited Birthing
    'fphU0NAtkgR.ROhaooOvVy6': 'nonphlCount',  // Non-PhilHealth Birthing
    'fphU0NAtkgR.AShovrLSE0w': 'edcCount',     // Early Childhood Development Ctr
    'fphU0NAtkgR.vVcCswCRAdz': 'dccCount',     // Day Care Centers (Public)
    'fphU0NAtkgR.OsBpUoeT7TM': 'pop06m',       // 0–6 Months Old
    'fphU0NAtkgR.TRG0BjIejbN': 'pop611m',      // 6–11 Months Old
    'fphU0NAtkgR.Il5B3f6IlDs': 'pop1223m',     // 12–23 Months Old
    'fphU0NAtkgR.eYLAx0Vr7Sy': 'pop24m',       // Children 2–3 Years
    'fphU0NAtkgR.qGIewCctkMb': 'pop4yr',       // Children 4 Years
    'fphU0NAtkgR.Kxta54gyCZJ': 'brgyGida',     // GIDA Barangays
    'fphU0NAtkgR.kftwEZWsYRz': 'brgyMount',    // Mountainous Barangays
    'fphU0NAtkgR.d6TeIZ3EvRI': 'brgyIsland',   // Island Barangays
    'fphU0NAtkgR.ckpMCPxVYah': 'brgyHrisk',    // High-Risk Areas
};

// Precomputed indicators + the poverty rate element -> fetched with AVERAGE so
// we get the true value (a percentage like 21.4, not an entry count).
const AVG_FIELDS = {
    'fphU0NAtkgR.FWwEflR7vNo': 'avgPoverty',   // Poverty Incidence (%)
    'Ls4w9cSg7DD': 'avgHh',                    // Average Household Size
    'l6bHo7eVbfX': 'children_0_59',           // % Children 0-59 months
    'njm8f3oUG0i': 'pregnant_lactating',       // % Pregnant/Lactating
    'MkVB5CZHcEE': 'indigenous',              // % Indigenous People
    'NcHGeIaVZMy': 'women_10_49',             // % Women 10-49 y/o
    'BqoQ67TbuP5': 'rhuPct',
    'WYOI8mD5KPI': 'bhsPct',
    'hJWIKbfilpF': 'primaryPct',
    'b4HeuJNwG9d': 'nonphlPct',
    'nmaqY9rzVTG': 'phlPct',
    'JkKe0d8ABzk': 'birthingPct',
    'fUdCtvTm2E5': 'edcPct',
    'bxXhSSaeink': 'dccPct',
    'BVNYLNOySni': 'childhoodPct',
    'CJlI1bgafcT': 'pop06mPct',
    'JH8vhs7uzWH': 'pop611mPct',
    'eT8xybXOT6z': 'pop1223mPct',
    'Gu17yyM4Lg7': 'pop24mPct',
    'La2y1iDHsEe': 'pop4yrPct',
    'tJN2XjUpqGV': 'brgyIslandPct',
    'zxhzZn6hnPB': 'brgyMountPct',
    'm38bqTzV86S': 'brgyGidaPct',
    'drOCcXqNDvq': 'brgyHriskPct',
    'tWzw5ESFNG7': 'regularPct',
};

// Income program indicators -> fetched with COUNT (number of reporting
// facilities/submissions in each class or source).
const COUNT_FIELDS = {
    'rDAb21MuR8x': 'income1',
    'G32SR0vmg9k': 'income2',
    'QfGCWWZVNVQ': 'income3',
    'eVukIdYX1YN': 'income4',
    'rHzzCEmQqDc': 'income5',
    'WnUwHmApiLc': 'agriculture',
    'ef9exxvt3PG': 'fishing',
    'vozXoXLaA1T': 'mining',
    'Q0yZ3qxoQ2X': 'tourism',
    'zt2rMXy47yU': 'otherIncome',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildQuery({ baseUrl, agg, fields, ou, ouMode, period }) {
    // One call per aggregationType: this gateway applies a single global
    // aggregation to every dx item, so SUM / AVERAGE / COUNT items must be
    // fetched separately (per-item `dx:uid/AGG` syntax is rejected: E7124).
    const parts = [
        `dimension=${encodeURIComponent('dx:' + Object.keys(fields).join(';'))}`,
        `dimension=${encodeURIComponent('pe:' + period)}`,
        `dimension=${encodeURIComponent('ou:' + ou)}`,
    ];
    if (ouMode) parts.push(`ouMode=${ouMode}`);
    parts.push(
        'showHierarchy=false',
        'hierarchyMeta=false',
        'includeMetadataDetails=true',
        'includeNumDen=true',
        'skipRounding=false',
        `aggregationType=${agg}`,
        'completedOnly=false',
        'outputIdScheme=UID',
    );
    return `${baseUrl}/analytics.json?${parts.join('&')}`;
}

export async function serveDemographicSocioEconomic(req, res, config) {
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

    // Retry wrapper: the DHIS2 gateway occasionally 409s on relative periods /
    // large org-unit lists (backend round-robin). A short backoff retries fix it.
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

    // Resolve the target org unit. National uses the fixed root. Region
    // selections use the hard-coded PSGC -> DHIS2 UID map (the instance's
    // region nodes don't carry the PSGC codes); province/municipality
    // selections resolve the 10-digit PSGC to an org unit UID by level + code.
    async function resolveOu() {
        if (!scope) return { ...NATIONAL_OU, scope: 'national' };
        if (scope === 'region') return regionOuByCode(code);
        const level = LEVELS[scope];
        // Some UAT codes drop a leading zero; try both the 10-digit and numeric form.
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
            // Scope selected but no matching org unit -> empty (dashboard empty state).
            return send(200, { source: 'dhis2', period: null, ou: null, values: {} });
        }

        const aggs = [
            { agg: 'SUM', fields: SUM_FIELDS },
            { agg: 'AVERAGE', fields: AVG_FIELDS },
            { agg: 'COUNT', fields: COUNT_FIELDS },
        ];
        const results = await Promise.all(
            aggs.map(({ agg, fields }) =>
                readJson(buildQuery({ baseUrl, agg, fields, ou: ou.id, ouMode: 'THIS_AND_DESCENDANTS', period }))
            ),
        );

        const values = {};
        const hasAny = results.some(({ rows = [] }) =>
            rows.some((row) => row[3] !== '' && row[3] != null),
        );
        const num = (raw) => {
            const n = Number(raw);
            return Number.isFinite(n) ? n : null;
        };
        for (const payload of results) {
            for (const row of payload.rows || []) {
                const dx = row[0];
                const raw = row[3];
                if (raw === '' || raw == null) continue;
                const n = num(raw);
                if (n === null) continue;
                const field = SUM_FIELDS[dx] ?? AVG_FIELDS[dx] ?? COUNT_FIELDS[dx];
                if (field) values[field] = n;
            }
        }

        // Progress-bar totals derived from the PDE counts (avoid the unreliable
        // "total facilities" factor-20 indicator).
        const primaryTotal = (values.rhuCount || 0) + (values.bhsCount || 0);
        const birthingTotal = (values.phlCount || 0) + (values.nonphlCount || 0);
        const childhoodTotal = (values.edcCount || 0) + (values.dccCount || 0);
        values.primaryTotal = primaryTotal;
        values.birthingTotal = birthingTotal;
        values.childhoodTotal = childhoodTotal;

        // Regular barangays: total minus the classified types (the dedicated
        // indicator applies a factor of 20 and is unreliable).
        values.regularIndicator = values.totalBrgys != null
            ? Math.max(0, values.totalBrgys - ((values.brgyIsland || 0) + (values.brgyMount || 0) + (values.brgyGida || 0)))
            : null;

        // If nothing reported anywhere in the subtree, surface an empty state.
        const periodLabel = hasAny ? (period === 'THIS_YEAR' ? String(currentYear) : period) : null;
        return send(200, { source: 'dhis2', period: periodLabel, ou, values });
    } catch (err) {
        console.warn('[DHIS2] demographic-socio-economic unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
