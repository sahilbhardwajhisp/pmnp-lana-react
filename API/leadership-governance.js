/**
 * Leadership & Governance dashboard — DHIS2 API call script.
 *
 * One file per dashboard (see API/service-delivery.js for the shared
 * conventions: server-side module, credentials from .env, retry against
 * the flaky gateway, ouMode=THIS_AND_DESCENDANTS scoping).
 *
 * This module owns ALL the DHIS2 fetching for the "Leadership &
 * Governance" dashboard. It fires two analytics.json calls in parallel:
 *   1. aggregationType=SUM     -> 27 items: barangay context PDEs, BNC
 *      functionality-status PINDs, national 15-policy aggregates,
 *      the 7-point criteria indicator, intervention PINDs, LNAP
 *      checklist proxies, and LGU governance-program achievement PDEs
 *   2. aggregationType=AVERAGE -> 1 precomputed % indicator
 *      (BNC % fully functional)
 *
 * Programs involved: `fphU0NAtkgR` M&E - LANA, `dRrc8Zv5xJl` LNAP -
 * Municipal LGU, `bnHaNO58LWc` LNAP - Barangay, `YEyKRIThy0b` (nutrition
 * situation report PDE). PDE items carry the `program.dataElement`
 * form; PINDs and indicators are bare UIDs.
 *
 * Source URL (kept for provenance; COUNT aggregation would return entry
 * counts, so SUM/AVERAGE are used per item):
 *   dimension=dx:EnQHRUkRRvF;ES7tm93fGhP;ApNvWDvom9Z;fphU0NAtkgR.pRPqk0ZlofS;
 *   dRrc8Zv5xJl.eC3mEBNUUJC;…;dRrc8Zv5xJl.IklumBipy5U
 *   &pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *
 * Note: the "Implementation of RA/NNC/DILG/EO/WASH policy" PDEs from the
 * source URL are NOT pulled — the widget's policy grid keeps its ODK
 * layout (all cells not-adopted) and the 15-policy aggregates above are
 * the only policy figures DHIS2 carries. Add them here + to the widget
 * if a per-policy view is ever wanted.
 *
 * Route: GET /api/dhis2/leadership-governance[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
 * Response:
 *   { source: 'dhis2', period: '2026'|null, ou: { name, scope }, values: {...} }
 *   When `period` is null / `values` is empty the dashboard shows its
 *   empty state (DHIS2 only, no ODK fallback).
 */

import { Buffer } from 'node:buffer';
import { regionOuByCode } from './geo-mapping.js';

const NATIONAL_OU = { id: 'DcGhhRsspFX', name: 'Philippines' };
const LEVELS = { region: 2, province: 3, municipality: 4 };

// SUM call: item UID -> dashboard field.
const SUM_FIELDS = {
    // --- Context (barangay counts) ---
    'fphU0NAtkgR.pRPqk0ZlofS': 'brgyCount',      // Number of Barangays
    'bnHaNO58LWc.W1GUyOJQ8S8': 'bncCount',       // Existence of BNC

    // --- BNC functionality status (PINDs; count LGUs reporting each status) ---
    'ApNvWDvom9Z': 'bncFull',          // Fully functional
    'jQhyxAFRXbE': 'bncSubstantial',  // Substantially functional
    'TtJMDMi9ePj': 'bncPartial',      // Partially functional
    'ycVlZdq09E3': 'bncNonFunctional', // Non-functional

    // --- 15-policy national aggregates + 7-point criteria ---
    'os6ESkaF7ia': 'policiesTarget',       // 15 Policies - target
    'yik2LVejrFg': 'policiesNotAdopted',  // 15 Policies - not adopted
    'ES7tm93fGhP': 'sevenPointCompleted',  // 7 point criteria - completed

    // --- Active PPAs (nutrition interventions, multiple) ---
    'ttkxieKzIpk': 'interventionsSensitive',
    'IEMgPma6WWH': 'interventionsSpecific',

    // --- LNAP quality checklist proxies (one per 7-point row) ---
    'YEyKRIThy0b.ClzSN64cwcs': 'lgNutriSitReport', // Nutrition situation report prepared
    'dRrc8Zv5xJl.m3wSbdZFFl1': 'lgEnablingGovernance', // Enabling governance program
    'dRrc8Zv5xJl.v8gxI0z1bc2': 'lgFundsAllocated', // Funds allocated for nutrition
    'dRrc8Zv5xJl.lpBy0iDDbNg': 'lgBudgetAllocation', // Budget allocation from the LGU
    'dRrc8Zv5xJl.dXHaAFojhfY': 'lgBudgetSource', // Budget indicated by budget source
    'dRrc8Zv5xJl.eC3mEBNUUJC': 'lgAipResolution', // AIP resolution on MNAP PPAs
    'dRrc8Zv5xJl.elgV5yQnvxR': 'lnApBaseline', // Baseline on PPAN indicators
    'dRrc8Zv5xJl.IklumBipy5U': 'lnApTargets', // Target indicators/outputs

    // --- LGU governance-program achievement PDEs (radar data source,
    //      carried for completeness; widget keeps the radar empty) ---
    'dRrc8Zv5xJl.BtESpXe2Hq0': 'lgTraining', // Completed NPM training
    'dRrc8Zv5xJl.E3bTiyj5b2K': 'lgMeetings', // Quarterly meetings presided
    'dRrc8Zv5xJl.DOEQ3xeIgQo': 'lgMinutes',   // Minutes documented
    'dRrc8Zv5xJl.Awz3KedXv0K': 'lgMonitoringVisits',
    'dRrc8Zv5xJl.EBp53lWKLxG': 'lgOptReport', // OPT Plus report updated
    'dRrc8Zv5xJl.z1OlPUoxcSN': 'lgLdpIntegration', // LNAP in LDP
    'dRrc8Zv5xJl.CHpOyFIhmkr': 'lgQuarterlyReport', // Quarterly monitoring report
    'dRrc8Zv5xJl.wNWSKKjd4aO': 'lgPir', // PIR conducted
    'dRrc8Zv5xJl.YD71JgDYjPf': 'lgFundsExpended', // Funds expended
};

// AVERAGE call: precomputed % indicators.
const AVG_FIELDS = {
    'EnQHRUkRRvF': 'pctBncFull', // %functionality status full
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildQuery({ baseUrl, agg, dxList, ou, ouMode, period }) {
    const parts = [
        `dimension=${encodeURIComponent('dx:' + dxList.join(';'))}`,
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

export async function serveLeadershipGovernance(req, res, config) {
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

    async function readJson(url, { attempts = 5 } = {}) {
        let last;
        for (let i = 0; i < attempts; i++) {
            try {
                const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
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

        const [sumPayload, avgPayload] = await Promise.all([
            readJson(buildQuery({ baseUrl, agg: 'SUM', dxList: Object.keys(SUM_FIELDS), ou: ou.id, ouMode: 'THIS_AND_DESCENDANTS', period })),
            readJson(buildQuery({ baseUrl, agg: 'AVERAGE', dxList: Object.keys(AVG_FIELDS), ou: ou.id, ouMode: 'THIS_AND_DESCENDANTS', period })),
        ]);

        const values = {};
        const put = (payload, map) => {
            for (const row of payload.rows || []) {
                const raw = row[3];
                if (raw === '' || raw == null) continue;
                const n = Number(raw);
                if (!Number.isFinite(n)) continue;
                const field = map[row[0]];
                if (field) values[field] = n;
            }
        };
        put(sumPayload, SUM_FIELDS);
        put(avgPayload, AVG_FIELDS);

        const hasAny = Object.keys(values).length > 0;
        if (hasAny) {
            const z = (k) => (values[k] ?? 0);
            values.interventionCount = z('interventionsSensitive') + z('interventionsSpecific');
        }

        const periodLabel = hasAny ? (period === 'THIS_YEAR' ? String(currentYear) : period) : null;
        return send(200, { source: 'dhis2', period: periodLabel, ou, values });
    } catch (err) {
        console.warn('[DHIS2] leadership-governance unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
