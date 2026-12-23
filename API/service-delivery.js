/**
 * Service Delivery dashboard — DHIS2 API call script.
 *
 * One file per dashboard (see API/demographic-socio-economic.js for the
 * shared conventions: server-side module, credentials from .env, retry
 * against the flaky gateway, ouMode=THIS_AND_DESCENDANTS scoping).
 *
 * This module owns ALL the DHIS2 fetching for the "Service Delivery"
 * dashboard. It fires two analytics.json calls in parallel:
 *   1. aggregationType=SUM     -> 20 nutrition-service counts (maternal
 *      care, deliveries, feeding practices, supplementation, SAM/MAM
 *      case management) + 8 demographic PDEs from the same program
 *      (population denominators the widget's percentage badges divide
 *      by — they feed the EXISTING card math, no new labels)
 *   2. aggregationType=AVERAGE -> 10 percentage indicators
 *
 * Source URLs the dashboard is based on (aggregationType=COUNT on the
 * count items would return entry counts, so SUM is used):
 *   Count : dimension=dx:fphU0NAtkgR.l2y7l70HypI;fphU0NAtkgR.oZ1caF6u01l;...
 *           &pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *   Percent: dimension=dx:XISlXGclASa;FPMNkPeABko;...&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *
 * Route: GET /api/dhis2/service-delivery[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
 * Response:
 *   { source: 'dhis2', period: '2026'|null, ou: { name, scope }, values: {...} }
 *   When `period` is null / `values` is empty the dashboard shows its
 *   empty state (DHIS2 only, no ODK fallback).
 */

import { Buffer } from 'node:buffer';
import { regionOuByCode } from './geo-mapping.js';

const NATIONAL_OU = { id: 'DcGhhRsspFX', name: 'Philippines' };
const LEVELS = { region: 2, province: 3, municipality: 4 };

// dx UID -> dashboard field (SUM call).
const SUM_FIELDS = {
    // --- Deliveries / births ---
    'fphU0NAtkgR.l2y7l70HypI': 'deliveries',     // Total Deliveries
    'fphU0NAtkgR.oZ1caF6u01l': 'liveBirths',     // Total Live Births
    'fphU0NAtkgR.HWvoYYiVdFv': 'lbw',            // Low Birth Weight
    'fphU0NAtkgR.xcUNfnwAZVs': 'fbd',            // Facility-Based Deliveries

    // --- Maternal supplementation ---
    'fphU0NAtkgR.Yvi6OllWmx4': 'ifaComplete',
    'fphU0NAtkgR.y4dhMlV6pPW': 'mmsComplete',
    'fphU0NAtkgR.kYYN001WZ2n': 'calciumComplete',

    // --- Feeding practices ---
    'fphU0NAtkgR.qMLIRxf6dK6': 'earlyBF',        // Breastfeeding initiation
    'fphU0NAtkgR.QXtTz3ceu5U': 'exclusiveBF',    // EBF (6m)
    'fphU0NAtkgR.S9fRHnAzgSR': 'continued1yr',   // Complementary feeding + continued BF

    // --- Infant supplementation ---
    'fphU0NAtkgR.OzWoJQgOqSh': 'va611',
    'fphU0NAtkgR.ZHFtC8HOIl9': 'va1259',
    'fphU0NAtkgR.WhmY8E41YdD': 'mnp6_11',
    'fphU0NAtkgR.YXzbiknQJxd': 'mnp_12_23',

    // --- PIMAM case management ---
    'fphU0NAtkgR.T6N5tbEFJHb': 'samCases',       // SAM cases identified
    'fphU0NAtkgR.nYGL01mAZLn': 'samCured',
    'fphU0NAtkgR.YwOFciVkIXL': 'mamCases',       // MAM cases identified
    'fphU0NAtkgR.Fn1ttzWMPPq': 'mamCured',
    'fphU0NAtkgR.cLdNXDVgYYR': 'samAdm',
    'fphU0NAtkgR.pnXiozj6qJW': 'mamAdm',

    // --- Demographic denominators (same program; feed the widget's
    //      existing percentage math, no new labels) ---
    'fphU0NAtkgR.FRfBfXX6SKY': 'pop059',
    'fphU0NAtkgR.jcEG7nAT8EB': 'popPLW',
    'fphU0NAtkgR.GibFmwkDHrj': 'popIP',
    'fphU0NAtkgR.OsBpUoeT7TM': 'pop06m',
    'fphU0NAtkgR.TRG0BjIejbN': 'pop611m',
    'fphU0NAtkgR.Il5B3f6IlDs': 'pop1223m',
    'fphU0NAtkgR.eYLAx0Vr7Sy': 'pop23yr',
    'fphU0NAtkgR.qGIewCctkMb': 'pop4yr',
};

// Percentage indicators (AVERAGE call).
const AVG_FIELDS = {
    'XISlXGclASa': 'pctLiveBirths',
    'FPMNkPeABko': 'pctLbw',
    'HEkJRhAopoP': 'pctFbd',
    'mtBQ8YG5q1C': 'pctEarlyBf',
    'W1e61gxLOYx': 'pctEbf',
    'HFrZ0DpMBK7': 'pctContFeeding',
    'bvxu2R90NFp': 'pctSamAdm',
    'mzue4vY0bph': 'pctSamCured',
    'x2hsFL0bHMJ': 'pctMamAdm',
    'UItF9ZqDUQ1': 'pctMamCured',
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

export async function serveServiceDelivery(req, res, config) {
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
            values.pop6_23 = z('pop611m') + z('pop1223m');
        }

        const periodLabel = hasAny ? (period === 'THIS_YEAR' ? String(currentYear) : period) : null;
        return send(200, { source: 'dhis2', period: periodLabel, ou, values });
    } catch (err) {
        console.warn('[DHIS2] service-delivery unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
