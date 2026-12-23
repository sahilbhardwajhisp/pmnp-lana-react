/**
 * Service Delivery – Nutrition Sensitive dashboard — DHIS2 API call script.
 *
 * One file per dashboard (see API/demographic-socio-economic.js for the
 * shared conventions: server-side module, credentials from .env, retry
 * against the flaky gateway, ouMode=THIS_AND_DESCENDANTS scoping).
 *
 * This module owns ALL the DHIS2 fetching for the "Service Delivery →
 * Nutrition Sensitive" dashboard. It fires two analytics.json calls in
 * parallel:
 *   1. aggregationType=SUM     -> 27 service-delivery counts (WASH, ECCD,
 *      4Ps, and Indigenous-People program items) + 2 demographic PDEs
 *      (households, barangays) so the "X of Y households" ratios stay
 *      computable
 *   2. aggregationType=AVERAGE -> 16 coverage/rate indicators (%)
 *
 * Source URLs the dashboard is based on (aggregationType=COUNT on the
 * count items returns entry counts, so SUM is used for the real figures):
 *   Count : dimension=dx:fphU0NAtkgR.HlJJyiMIh1X;fphU0NAtkgR.SS7MDP3v5RQ;
 *           ...&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *   Percent: dimension=dx:gsBpHeOWL0b;G7GWt4GyabL;...&pe:THIS_YEAR&filter=ou:USER_ORGUNIT
 *
 * Route: GET /api/dhis2/nutrition-sensitive[?year=YYYY&scope=region|province|municipality&code=<PSGC>]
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
    // --- WASH ---
    'fphU0NAtkgR.HlJJyiMIh1X': 'wash_safe_water',          // HH w/ safe water supply
    'fphU0NAtkgR.SS7MDP3v5RQ': 'wash_sanitation_mgt',      // Safely managed sanitation
    'fphU0NAtkgR.iebrkflrw0T': 'wash_safe_drinking',       // Safely managed drinking water
    'fphU0NAtkgR.UeQ49z8anB2': 'wash_zod_barangays',       // Zero Open Defecation brgys
    'fphU0NAtkgR.ZA2VQE52hN7': 'wash_safe_water_l1',       // Households Level I
    'fphU0NAtkgR.fX5s05HJtgt': 'wash_safe_water_l2',       // Households Level II
    'fphU0NAtkgR.yvv1fo7OY1Y': 'wash_safe_water_l3',       // Households Level III
    'fphU0NAtkgR.spYnowoKiCP': 'wash_bs_flush_septic',     // Flush toilet + septic tank
    'fphU0NAtkgR.hMlvnzAuv3G': 'wash_bs_flush_sewer',      // Flush toilet + sewerage
    'fphU0NAtkgR.OvY7TbOsL2u': 'wash_bs_vip',              // VIP latrine

    // --- ECCD / 4Ps ---
    'fphU0NAtkgR.clwNjmJ5EDJ': 'eccd_enrolled_total',      // Enrolled 2<5y
    'fphU0NAtkgR.snsFgDvtA3B': 'eccd_2_4y',
    'fphU0NAtkgR.kvn4nSowiCM': 'eccd_4_5y',
    'fphU0NAtkgR.tZifAEWlaqA': 'eccd_3_5y',
    'fphU0NAtkgR.TZyPi41YulY': 'eccd_daycare_brgy',        // Brgys w/ Day Care Centers
    'fphU0NAtkgR.pLxuQ2VUQjW': 'ffg_4ps_female',           // 4Ps female grantees <5y
    'fphU0NAtkgR.ajJcR6AiJwp': 'fcu_4ps_children',         // 4Ps children <5y
    'fphU0NAtkgR.xdMuEHnQGkx': 'eccd_improved',            // Renovated Day Care Centers
    'fphU0NAtkgR.pIm3mxggm0D': 'eccd_CDW',                 // Brgys with CDWs
    'fphU0NAtkgR.YEvi1lHGbsk': 'hhip4pspop_fhis',          // 4Ps IP households

    // --- Indigenous Peoples ---
    'fphU0NAtkgR.OleD2RBOTIF': 'ip_hh_pmnp',               // HH benefiting from PMNP
    'fphU0NAtkgR.imKNcu0pGil': 'ip_anc',                   // Women ANC access
    'fphU0NAtkgR.iLQRtijtr3t': 'ip_pnc',                   // Women PNC access
    'fphU0NAtkgR.DHJbIxSIZ8N': 'ip_iycf',                  // HH with IYCF access
    'fphU0NAtkgR.aUPxLCYsrxu': 'ip_ms',                    // HH micronutrient supp.
    'fphU0NAtkgR.Im63QR7oeSZ': 'ip_eccdm',                 // Women ECCD access
    'fphU0NAtkgR.zJy8gbMuhx9': 'ip_eccdc',                 // HH with ECCD access

    // --- Context PDEs so the ratios stay computable ---
    'fphU0NAtkgR.xbtRzC2dbDU': 'households',               // Estimated Households
    'fphU0NAtkgR.pRPqk0ZlofS': 'brgys',                    // Number of Barangays
};

// Coverage / rate indicators (AVERAGE call).
const AVG_FIELDS = {
    'gsBpHeOWL0b': 'pctWaterSupply',
    'G7GWt4GyabL': 'pctSanitation',
    'yskHIZfPBGI': 'pctSafeDrinking',
    'NemKrJlzLNw': 'pctZodBrgy',
    'CEOdQKiLDqW': 'pctL1',
    'LM5jVLeTcnx': 'pctL2',
    'g7zIveQf62e': 'pctL3',
    'kbcIamJFF5s': 'pctSeptic',
    'Du775iydpIZ': 'pctSewer',
    'yZqNc0R4tcS': 'pctVip',
    'aofpz2wE63w': 'pctEccEnroll',
    'tcjeZznjZEb': 'pctEcc2to4',
    'cqxt4IUdb6X': 'pctEcc4to5',
    'Vu2n82XE3eg': 'pctEcc3to5',
    'xs72RLNLhLJ': 'pctMunIPCoverage',
    'dWHdSSJqD9B': 'pctIphhPmnp',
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

export async function serveNutritionSensitive(req, res, config) {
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
            // Widget-consistent derived percentage (falls back when the DHIS2
            // indicator for a card is absent).
            values.TotalHH = z('households');
            values.TotalBrgys = z('brgys');
        }

        const periodLabel = hasAny ? (period === 'THIS_YEAR' ? String(currentYear) : period) : null;
        return send(200, { source: 'dhis2', period: periodLabel, ou, values });
    } catch (err) {
        console.warn('[DHIS2] nutrition-sensitive unavailable:', err.message);
        return send(502, { error: 'DHIS2 analytics unavailable' });
    }
}
