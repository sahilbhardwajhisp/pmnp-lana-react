/**
 * Data & Information Systems dashboard — DHIS2 API call script.
 *
 * One file per dashboard (see API/demographic-socio-economic.js for the
 * shared conventions: server-side module, credentials from .env, retry
 * against the flaky gateway, ouMode=THIS_AND_DESCENDANTS scoping).
 *
 * This module owns ALL the DHIS2 fetching for the "Data & Information
 * Systems" dashboard. It fires two analytics.json calls in parallel:
 *   1. aggregationType=SUM     -> 28 count items (hardware quantities,
 *      BHS/MNAO facility splits, information-system presence, licensed
 *      office software)
 *   2. aggregationType=AVERAGE -> 4 coverage indicators
 *      (% PC with internet, % PC without internet, % PC with licensed
 *      office software, % PC with printers)
 *
 * Source URLs the dashboard is based on (aggregationType=COUNT on the
 * count items returns entry counts, so SUM is used for the real
 * quantities; your count URL used completedOnly=true, which is
 * equivalent here since empty cells contribute nothing):
 *   Count : dimension=dx:zCJGykEzpWT;nmYKMV34NPO;...&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *   Percent: dimension=dx:gFTmykPkGHJ;HEs4EeM7CPO;piLKFFIG0Az;StYbl4LQcaS
 *           &pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *
 * Route: GET /api/dhis2/data-information-system[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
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
    // --- Hardware totals (facility-wide) ---
    'zCJGykEzpWT': 'pcWithNet',          // computers/laptops with internet
    'nmYKMV34NPO': 'pcWithoutNet',       // computers/laptops without internet
    'imHlvekI25s': 'emergencyLights',    // total emergency lights
    'T1eh7Sm74dI': 'generators',         // total standby generator sets
    'eHpPsUCtsPH': 'printers',           // total printers

    // --- BHS vs MNAO ("NO" in DHIS2 names = municipal Nutritional
    //     Assistance Office) facility splits ---
    'fphU0NAtkgR.vNqdc3mPTWL': 'pcWithNetBhs',
    'fphU0NAtkgR.TtuFPeJLAF3': 'pcWithNetMnao',
    'fphU0NAtkgR.Iw7yjRxlAlo': 'pcWithoutNetBhs',
    'fphU0NAtkgR.WHfI6QELVN0': 'pcWithoutNetMnao',
    'fphU0NAtkgR.vqUj3cQ6oXU': 'printersBhs',
    'fphU0NAtkgR.bqAy0Tvqz0T': 'printersMnao',
    'fphU0NAtkgR.RFyRu40mFbd': 'generatorsBhs',
    'fphU0NAtkgR.AjRonSYCcTV': 'generatorsMnao',
    'fphU0NAtkgR.lM9CtReA1zx': 'emergencyLightsBhs',
    'fphU0NAtkgR.RDfwdHWBViO': 'emergencyLightsMnao',

    // --- Information systems "present" counts ---
    'fphU0NAtkgR.NungB1qDUdQ': 'fhsisYes',
    'fphU0NAtkgR.JAgvrXNmFra': 'optYes',
    'fphU0NAtkgR.IdrYsxQOxgw': 'pmnpYes',
    'fphU0NAtkgR.mcovxYRlr3B': 'mellpiYes',
    'fphU0NAtkgR.OnUq9S498X1': 'iclinicsysYes',
    'fphU0NAtkgR.t42kqxPjMFF': 'othersysYes',

    // --- "present (yes+no)" indicators: how many LGUs answered ---
    'FMui8bzs7yi': 'licensedSoftwareLguCount',
    'OpRat7mDHEx': 'fhsisRespondingLguCount',
    'FpY9fSZDGtL': 'optRespondingLguCount',
    'sSysFoDFmiz': 'pmnpRespondingLguCount',
    'pSCxR130SJV': 'mellpiRespondingLguCount',
    'RWa1vJjoWEJ': 'iclinicsysRespondingLguCount',
    'aINpzscL4G6': 'othersysRespondingLguCount',
};

// Coverage indicators (AVERAGE call).
const AVG_FIELDS = {
    'gFTmykPkGHJ': 'pctPcWithInternet',
    'HEs4EeM7CPO': 'pctPcWithoutInternet',
    'piLKFFIG0Az': 'pctPcLicensedSoftware',
    'StYbl4LQcaS': 'pctPcWithPrinters',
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

export async function serveDataInformationSystem(req, res, config) {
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
            // Widget-consistent derived figures
            values.totalPCs = z('pcWithNet') + z('pcWithoutNet');
        }

        const periodLabel = hasAny ? (period === 'THIS_YEAR' ? String(currentYear) : period) : null;
        return send(200, { source: 'dhis2', period: periodLabel, ou, values });
    } catch (err) {
        console.warn('[DHIS2] data-information-system unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
