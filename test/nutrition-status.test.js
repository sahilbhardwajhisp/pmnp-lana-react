import assert from 'node:assert/strict';
import test from 'node:test';
import { serveNutritionStatus } from '../API/nutrition-status.js';

// The supplied 2026 DHIS2 export, with the unused factor columns omitted.
const columns = ['dx', 'pe', 'value', 'numerator', 'denominator'];
const rows = [
    ['J8JZw8I6x9K', '2026', '12.57', '10411.0', '82837.0'],
    ['TuNwUX14NFy', '2026', '76.2', '63123.0', '82837.0'],
    ['ZS4DNYsjHoR', '2026', '76.44', '63322.0', '82837.0'],
    ['kO5bMUukcGC', '2026', '9.89', '8193.0', '82837.0'],
    ['zsDpL8uRYec', '2026', '408.33', '58110.0', '14231.0'],
    ['Qukygje8jIQ', '2026', '11.36', '1616.0', '14231.0'],
    ['PJRuLRVX1K0', '2026', '65.74', '9355.0', '14231.0'],
    ['FiGx9kWLcNh', '2026', '49.35', '7023.0', '14231.0'],
];
const payload = (names, rows) => ({ headers: names.map(name => ({ name })), rows });

async function run(t, indicators, counts = [], query = 'year=2026') {
    const requests = [];
    t.mock.method(globalThis, 'fetch', async input => {
        const url = new URL(input);
        requests.push(url.searchParams);
        return Response.json(url.searchParams.get('aggregationType') === 'SUM'
            ? payload(['dx', 'pe', 'value'], counts) : indicators);
    });
    const res = {
        writeHead(status) { this.status = status; },
        end(body) { this.body = JSON.parse(body); },
    };
    await serveNutritionStatus({ method: 'GET', url: `/api/dhis2/nutrition-status?${query}` }, res, {
        DHIS2_BASE_URL: 'https://dhis2.invalid/api', DHIS2_USERNAME: 'fixture', DHIS2_PASSWORD: 'fixture',
    });
    assert.equal(res.status, 200);
    return { ...res.body, requests };
}

test('maps both OPT+ versions from the supplied rows without adding coverage or capping rates', async t => {
    const { values, period, requests } = await run(t, payload(columns, rows));
    assert.equal(period, '2026');
    assert.deepEqual(values, {
        stunted: 10411, pctStunting: 12.57, wasted: 63123, pctWasting: 76.2,
        underweight: 63322, pctUnderweight: 76.44, overweight: 8193, pctOverweight: 9.89, optCount: 82837,
        stuntedV2: 58110, pctStuntingV2: 408.33, wastedV2: 1616, pctWastingV2: 11.36,
        underweightV2: 9355, pctUnderweightV2: 65.74, overweightV2: 7023, pctOverweightV2: 49.35, optCountV2: 14231,
    });
    const q = requests.find(p => p.get('aggregationType') !== 'SUM');
    const dx = q.getAll('dimension').find(d => d.startsWith('dx:')).slice(3).split(';');
    assert.deepEqual(dx.sort(), rows.map(r => r[0]).sort());
    const countQuery = requests.find(p => p.get('aggregationType') === 'SUM');
    assert.deepEqual(
        countQuery.getAll('dimension').find(d => d.startsWith('dx:')).slice(3).split(';').sort(),
        ['GYUzBjNGbdJ', 'Xeh0z8r2ow8', 'prlKNHhZ1yb', 'SV1eFesKEYT', 'kD4M0W876FE', 'Nru5jM59i7I', 'aQDhZCgclug', 'iMZSmZ0u8RP', 'fphU0NAtkgR.QWSbexgK5gJ', 'fphU0NAtkgR.YgjEkEuZgdy'].sort(),
    );
    assert.equal(q.get('includeNumDen'), 'true');
    assert.equal(q.get('aggregationType'), null); // Match the indicator definitions, as in the source URL.
    for (const p of requests) {
        assert.deepEqual(p.getAll('filter'), ['ou:DcGhhRsspFX']);
        assert.ok(p.getAll('dimension').includes('pe:2026'));
    }
});

test('uses named columns, the selected region and year, and distinguishes zero from missing', async t => {
    const { values, requests } = await run(t, payload(['denominator', 'ou', 'pe', 'value', 'dx', 'numerator'], [
        ['100', 'spXTh9hs5dz', '2025', '0', 'Qukygje8jIQ', '0'],
        ['100', 'spXTh9hs5dz', '2025', '', 'm2SGSWRMJZt', null],
        ['42', 'spXTh9hs5dz', '2024', '100', 'Qukygje8jIQ', '42'],
        ['12', 'other', '2025', '100', 'Qukygje8jIQ', '12'],
    ]), [], 'year=2025&scope=region&code=0300000000');
    assert.deepEqual(values, { wastedV2: 0, pctWastingV2: 0, optCountV2: 100 });
    assert.ok(requests.every(p => p.get('filter') === 'ou:spXTh9hs5dz' && p.getAll('dimension').includes('pe:2025')));
});

test('retains standalone v1 counts where no ratio is reported and never borrows them for v2', async t => {
    const { values } = await run(t, payload(columns, [
        rows[0],
        ['Qukygje8jIQ', '2026', '9', '9', '100'],
        ['PJRuLRVX1K0', '2026', '10', '12', '120'],
    ]), [
        ['fphU0NAtkgR.QWSbexgK5gJ', '2026', '200'],
        ['fphU0NAtkgR.YgjEkEuZgdy', '2026', '150'],
        ['GYUzBjNGbdJ', '2026', '3'],
        ['prlKNHhZ1yb', '2026', '0'],
    ]);
    assert.deepEqual(values, {
        stunted: 3, pctStunting: 12.57, optCount: 200, optCountV2: 150, underweight: 0,
        wastedV2: 9, pctWastingV2: 9, underweightV2: 12, pctUnderweightV2: 10,
    }); // Conflicting v2 denominators must not replace the dedicated count total.
});

test('supports THIS_YEAR rows when no explicit year is provided', async t => {
    const { values, period, requests } = await run(t, payload([
        'dx', 'pe', 'value', 'numerator', 'denominator'
    ], [['J8JZw8I6x9K', 'THIS_YEAR', '12.5', '5', '40']]), [], '');
    assert.equal(period, String(new Date().getFullYear()));
    assert.equal(values.pctStunting, 12.5);
    assert.equal(values.stunted, 5);
    assert.equal(values.optCount, 40);
    assert.ok(requests.every(p => p.getAll('dimension').includes('pe:THIS_YEAR')));
});

test('a selection with no reported figures keeps the existing empty state', async t => {
    const { values, period } = await run(t, payload(columns, []));
    assert.deepEqual(values, {});
    assert.equal(period, null);
});
