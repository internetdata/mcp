// Usage, usage alerts, narrower API keys and plans: what each tool asks the API for, and what a model reads back.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { InternetData } from '@internetdata/internetdata';

import { createTools } from '../dist/index.js';

const spec = JSON.parse(readFileSync(new URL('../spec/openapi.json', import.meta.url), 'utf8'));

const NAMES = [
    'usage_series', 'usage_top', 'list_usage_alerts', 'save_usage_alert', 'delete_usage_alert',
    'create_api_key', 'rotate_api_key', 'revoke_api_key', 'list_plans',
];
const READ_ONLY = ['usage_series', 'usage_top', 'list_usage_alerts', 'list_plans'];
const MUTATING = ['save_usage_alert', 'delete_usage_alert', 'create_api_key', 'rotate_api_key', 'revoke_api_key'];
const DESTRUCTIVE = ['delete_usage_alert', 'rotate_api_key', 'revoke_api_key'];

const ID = '4e1c2b3a-7d6e-4f5a-8b9c-0d1e2f3a4b5c';
const NOW = '2026-12-31T07:00:00Z';

const SERIES = {
    since: '2026-12-01T00:00:00Z', until: '2026-12-31T00:00:00Z', grain: 'day', exact: true, total: 42,
    series: [{ value: 'all', label: '', total: 42, points: [{ time: '2026-12-30T00:00:00Z', count: 42 }] }],
};
const TOP = {
    since: '2026-12-01T00:00:00Z', until: '2026-12-31T00:00:00Z', by: 'country', total: 42, through: '2026-12-30',
    rows: [{ value: 'US', label: '', count: 30 }, { value: 'DE', label: '', count: 12 }],
};
const ALERT = {
    id: ID, name: 'Halfway', label: 'Halfway', threshold_pct: 50, created: NOW, updated: NOW,
};
const CREATED_KEY = {
    id: ID, name: 'staging', key: 'id_live_secret_123', key_prefix: 'id_live_s',
    allowed_cidrs: ['203.0.113.0/24'], allowed_scopes: ['ip.lookup'], expires: '2027-04-01T00:00:00Z',
};
const ROTATED_KEY = {
    id: ID, key: 'id_live_rotated_456', key_prefix: 'id_live_r',
};
const PLANS = {
    currency: 'USD',
    current: { key: 'free', name: 'Free', interval: null },
    scheduled: { key: 'starter', name: 'Starter', interval: 'month', effective_at: '2027-02-01T00:00:00Z' },
    blocked_by: null,
    plans: [{
        key: 'starter', name: 'Starter', tier: 'starter', requests_per_month: 100000,
        overage_cents_per_1000: 15,
        prices: [{ interval: 'month', amount_cents: 4900, payment_url: 'https://app.internetdata.io/billing/buy?p=1' }],
    }],
};

function api(answers, otherwise = [404, { rc: 'NOT_FOUND' }]) {
    const asked = [];
    const fetch = async (request) => {
        const url = new URL(request.url);
        const text = await request.text();
        asked.push({
            call: `${request.method} ${url.pathname}${url.search}`, body: text === '' ? undefined : JSON.parse(text),
        });
        const [status, body] = answers[`${request.method} ${url.pathname}`] ?? otherwise;
        return new Response(JSON.stringify(body), { status: status, headers: { 'content-type': 'application/json' } });
    };
    const client = new InternetData({ apiKey: 'k', retries: 0, fetch: fetch });
    const tools = new Map(createTools({ client: client, account: true }).map((d) => [d.tool.name, d]));
    return {
        asked: asked,
        tools: tools,
        call: async (name, args = {}) => {
            const { tool, handler } = tools.get(name);
            const out = await handler(args);
            if (out.isError === true) {
                assert.equal(out.structuredContent, undefined);
                return JSON.parse(out.content[0].text);
            }
            const ajv = new Ajv({ strict: false, allErrors: true });
            addFormats(ajv);
            const validate = ajv.compile({ ...tool.outputSchema, additionalProperties: false });
            assert.ok(validate(out.structuredContent), `${name}: ${ajv.errorsText(validate.errors)}`);
            assert.deepEqual(JSON.parse(out.content[0].text), out.structuredContent);
            return out.structuredContent;
        },
    };
}

test('the account tools are offered by group, and never on the bare read-only set', () => {
    const client = new InternetData({ apiKey: 'k' });
    const without = createTools({ client: client }).map((d) => d.tool.name);
    const added = createTools({ client: client, account: true }).map((d) => d.tool.name);
    const deliveriesOnly = createTools({ client: client, deliveries: true }).map((d) => d.tool.name);
    for (const name of NAMES) {
        assert.equal(without.includes(name), false, name);
        assert.equal(deliveriesOnly.includes(name), false, `deliveries: true must not mount ${name}`);
        assert.equal(added.includes(name), true, name);
    }

    const hosted = createTools({ client: client, account: { deliveries: true, usage: true } }).map((d) => d.tool.name);
    const usageNames = ['usage_series', 'usage_top', 'list_usage_alerts', 'save_usage_alert', 'delete_usage_alert'];
    const localOnly = ['delivery_secret', 'create_api_key', 'rotate_api_key', 'revoke_api_key', 'list_plans'];
    for (const name of usageNames) {
        assert.equal(hosted.includes(name), true, name);
    }
    for (const name of localOnly) {
        assert.equal(hosted.includes(name), false, name);
    }

    const keysOnly = createTools({ client: client, account: { apiKeys: true } }).map((d) => d.tool.name);
    assert.deepEqual(keysOnly.filter((n) => NAMES.includes(n)), ['create_api_key', 'rotate_api_key', 'revoke_api_key']);
    const plansOnly = createTools({ client: client, account: { plans: true } }).map((d) => d.tool.name);
    assert.deepEqual(plansOnly.filter((n) => NAMES.includes(n)), ['list_plans']);
});

test('each says by its hints whether it changes or destroys, and warns about secrets and rotation', () => {
    const { tools } = api({});
    for (const name of NAMES) {
        const { tool } = tools.get(name);
        assert.ok(tool.title);
        assert.equal(tool.annotations.title, tool.title, name);
        assert.equal(tool.annotations.readOnlyHint, READ_ONLY.includes(name), name);
        assert.equal(tool.annotations.destructiveHint, DESTRUCTIVE.includes(name), name);
        assert.equal(tool.annotations.openWorldHint, false, name);
        assert.equal(tool.inputSchema.additionalProperties, false, name);
        assert.doesNotMatch(JSON.stringify(tool.outputSchema), /"nullable"|"enum"/, name);
        assert.ok(tool.description.length < 2000, `${name}: a client cuts a longer description`);
        assert.doesNotMatch(tool.description.replace(/`[^`]*`/g, ''), /\b(?:id|ids|Id|Ids)\b/, `${name}: bare id`);
    }
    for (const name of MUTATING) {
        assert.match(tools.get(name).tool.description, /changes the organization's account.*\byes\b/s, name);
    }
    for (const name of ['create_api_key', 'rotate_api_key']) {
        assert.match(tools.get(name).tool.description, /stays in this conversation/, name);
    }
    assert.match(tools.get('rotate_api_key').tool.description, /stops working at once.*client config/s);
});

test('input enums and bounds are derived from the pinned spec', () => {
    const { tools } = api({});
    const seriesBy = spec.paths['/api/v1/iam/usage'].get.parameters.find((p) => p.name === 'by').schema.enum;
    const topBy = spec.paths['/api/v1/iam/usage/top'].get.parameters.find((p) => p.name === 'by').schema.enum;
    const alertReq = spec.components.schemas.UsageAlertCreateRequest.properties;
    assert.deepEqual(tools.get('usage_series').tool.inputSchema.properties.by.enum, seriesBy);
    assert.deepEqual(tools.get('usage_top').tool.inputSchema.properties.by.enum, topBy);
    assert.equal(tools.get('save_usage_alert').tool.inputSchema.properties.name.maxLength, alertReq.name.maxLength);
    assert.equal(tools.get('save_usage_alert').tool.inputSchema.properties.threshold_pct.minimum,
        alertReq.threshold_pct.minimum);
    assert.equal(tools.get('save_usage_alert').tool.inputSchema.properties.threshold_pct.maximum,
        alertReq.threshold_pct.maximum);
});

test('usage_series and usage_top send their query parameters and answer in the spec schema', async () => {
    const { call, asked } = api({
        'GET /api/v1/iam/usage': [200, { rc: 'SUCCESS', ...SERIES }],
        'GET /api/v1/iam/usage/top': [200, { rc: 'SUCCESS', ...TOP }],
    });
    assert.deepEqual(await call('usage_series', {
        since: '2026-12-01T00:00:00Z', until: '2026-12-31T00:00:00Z', by: 'key',
    }), SERIES);
    assert.deepEqual(await call('usage_top', { by: 'country', since: '2026-12-01T00:00:00Z' }), TOP);
    assert.deepEqual(asked.map((a) => a.call), [
        'GET /api/v1/iam/usage?since=2026-12-01T00%3A00%3A00Z&until=2026-12-31T00%3A00%3A00Z&by=key',
        'GET /api/v1/iam/usage/top?by=country&since=2026-12-01T00%3A00%3A00Z',
    ]);
});

test('usage_series caps huge multi-series answers ahead of the series unless detail is full', async () => {
    const points = Array.from({ length: 100 }, (_, i) => ({
        time: new Date(Date.UTC(2026, 11, 1, i)).toISOString(), count: i + 1,
    }));
    const big = {
        ...SERIES, grain: 'hour', total: 66_000,
        series: Array.from({ length: 12 }, (_, i) => ({
            value: `k${i}`, label: `Key ${i}`, total: (i + 1) * 1000, points: points,
        })),
    };
    const { call } = api({ 'GET /api/v1/iam/usage': [200, { rc: 'SUCCESS', ...big }] });
    const short = await call('usage_series', { by: 'key' });
    assert.equal(Object.keys(short)[0], 'truncated', 'truncated goes ahead of the series');
    assert.deepEqual(
        [short.truncated.series_shown, short.truncated.series_total, short.truncated.points_shown,
            short.truncated.points_total],
        [10, 12, 400, 1200],
    );
    assert.equal(short.series.length, 10);
    assert.equal(short.series[0].value, 'k11', 'highest-total series kept first');
    assert.equal(short.series[0].points.length, 40);
    assert.equal(short.series[0].points[0].count, 61, 'keeps the most recent points');

    const full = await call('usage_series', { by: 'key', detail: 'full' });
    assert.equal(full.truncated, undefined);
    assert.equal(full.series.length, 12);
    assert.equal(full.series[0].points.length, 100);

    // Many series under the point budget stay whole instead of dropping series past 10.
    const smallMany = {
        ...SERIES, grain: 'day', total: 60,
        series: Array.from({ length: 12 }, (_, i) => ({
            value: `k${i}`, label: `Key ${i}`, total: 5, points: points.slice(0, 5),
        })),
    };
    const smallOut = await api({ 'GET /api/v1/iam/usage': [200, { rc: 'SUCCESS', ...smallMany }] })
        .call('usage_series', { by: 'key' });
    assert.equal(smallOut.truncated, undefined);
    assert.equal(smallOut.series.length, 12);

    // A single long series uses the full 400-point budget instead of cutting down to 40.
    const longOne = {
        ...SERIES, grain: 'day', total: 425,
        series: [{
            value: 'all', label: '', total: 425,
            points: Array.from({ length: 425 }, (_, i) => ({
                time: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(), count: i + 1,
            })),
        }],
    };
    const oneOut = await api({ 'GET /api/v1/iam/usage': [200, { rc: 'SUCCESS', ...longOne }] })
        .call('usage_series', {});
    assert.equal(oneOut.truncated.points_shown, 400);
    assert.equal(oneOut.truncated.points_total, 425);
    assert.equal(oneOut.series[0].points.length, 400);
    assert.equal(oneOut.series[0].points[0].count, 26);
});

test('usage alerts list, add, update (including clearing name) and delete', async () => {
    const { call, asked } = api({
        'GET /api/v1/iam/usage/alerts': [200, { rc: 'SUCCESS', alerts: [ALERT], max: 10 }],
        'POST /api/v1/iam/usage/alerts': [201, { rc: 'SUCCESS', alert: ALERT }],
        [`PUT /api/v1/iam/usage/alerts/${ID}`]: [200, { rc: 'SUCCESS', alert: { ...ALERT, name: '', label: '50%' } }],
        [`DELETE /api/v1/iam/usage/alerts/${ID}`]: [200, { rc: 'SUCCESS' }],
    });
    assert.deepEqual(await call('list_usage_alerts'), { alerts: [ALERT], max: 10 });
    assert.deepEqual(await call('save_usage_alert', { name: 'Halfway', threshold_pct: 50 }), { alert: ALERT });
    assert.deepEqual(await call('save_usage_alert', { id: ID, name: '' }),
        { alert: { ...ALERT, name: '', label: '50%' } });
    assert.deepEqual(await call('delete_usage_alert', { id: ID }), { deleted: ID });
    assert.deepEqual(asked.slice(1, 3).map((a) => [a.call, a.body]), [
        ['POST /api/v1/iam/usage/alerts', { name: 'Halfway', threshold_pct: 50 }],
        [`PUT /api/v1/iam/usage/alerts/${ID}`, { name: '' }],
    ]);
});

test('API keys create, rotate self and revoke self', async () => {
    const { call, asked } = api({
        'POST /api/v1/iam/apikeys': [200, { rc: 'SUCCESS', ...CREATED_KEY }],
        'POST /api/v1/iam/apikeys/self/rotate': [200, { rc: 'SUCCESS', ...ROTATED_KEY }],
        'POST /api/v1/iam/apikeys/self/revoke': [200, { rc: 'SUCCESS' }],
    });
    const made = await call('create_api_key', {
        name: 'staging', allowed_scopes: ['ip.lookup'], allowed_cidrs: ['203.0.113.0/24'],
        expires: '2027-04-01T00:00:00Z',
    });
    assert.deepEqual(made, CREATED_KEY);
    assert.deepEqual(await call('create_api_key', { name: 'forever', allowed_scopes: ['ip.lookup'], expires: null }),
        CREATED_KEY);
    assert.deepEqual(await call('rotate_api_key'), ROTATED_KEY);
    assert.deepEqual(await call('revoke_api_key'), { revoked: true });
    assert.deepEqual(asked.map((a) => [a.call, a.body]), [
        ['POST /api/v1/iam/apikeys', {
            name: 'staging', allowed_scopes: ['ip.lookup'], allowed_cidrs: ['203.0.113.0/24'],
            expires: '2027-04-01T00:00:00Z',
        }],
        ['POST /api/v1/iam/apikeys', { name: 'forever', allowed_scopes: ['ip.lookup'], expires: null }],
        ['POST /api/v1/iam/apikeys/self/rotate', undefined],
        ['POST /api/v1/iam/apikeys/self/revoke', undefined],
    ]);
});

test('list_plans answers plans with payment links, current plan and scheduled change (or null)', async () => {
    const { call } = api({
        'GET /api/v1/iam/billing/plans': [200, { rc: 'SUCCESS', ...PLANS }],
    });
    assert.deepEqual(await call('list_plans'), PLANS);
    const bare = { ...PLANS, scheduled: null, blocked_by: 'BILLING' };
    const other = api({ 'GET /api/v1/iam/billing/plans': [200, { rc: 'SUCCESS', ...bare }] });
    assert.deepEqual(await other.call('list_plans'), bare);
});

test('bad or contradictory arguments are refused before any request is sent', async () => {
    const { call, asked } = api({});
    for (const [name, args, field] of [
        ['usage_series', { since: '2026-12-01' }, 'since'],
        ['usage_series', { by: 'country' }, 'by'],
        ['usage_top', {}, 'by'],
        ['usage_top', { by: 'nope' }, 'by'],
        ['list_usage_alerts', { extra: 1 }, 'extra'],
        ['save_usage_alert', { name: 'x' }, 'threshold_pct'],
        ['save_usage_alert', { id: ID }, 'id'],
        ['save_usage_alert', { threshold_pct: 0 }, 'threshold_pct'],
        ['delete_usage_alert', { id: '..' }, 'id'],
        ['create_api_key', { name: '   ', allowed_scopes: ['ip.lookup'] }, 'name'],
        ['create_api_key', { name: 'x', allowed_scopes: [] }, 'allowed_scopes'],
        ['create_api_key', { name: 'x', allowed_scopes: ['ip.lookup'], expires: '2027-04-01' }, 'expires'],
        ['rotate_api_key', { id: ID }, 'id'],
        ['revoke_api_key', { id: ID }, 'id'],
        ['list_plans', { tier: 'max' }, 'tier'],
    ]) {
        const { error } = await call(name, args);
        assert.equal(error?.kind, 'invalid_argument', `${name} ${JSON.stringify(args)}`);
        assert.match(error.message, new RegExp(`\\b${field}\\b`), `${name} ${JSON.stringify(args)}`);
    }
    assert.deepEqual(asked, []);
});

test('refusals name the exact permission or API code and what to do about it', async () => {
    const u403 = (await api({ 'GET /api/v1/iam/usage': [403, { rc: 'FORBIDDEN' }] }).call('usage_series')).error;
    assert.match(u403.message, /^FORBIDDEN: .*See usage/);

    const a403 = (await api({ 'GET /api/v1/iam/usage/alerts': [403, { rc: 'FORBIDDEN' }] })
        .call('list_usage_alerts')).error;
    assert.match(a403.message, /See usage.*Manage usage alerts/);

    const m403 = (await api({ 'POST /api/v1/iam/usage/alerts': [403, { rc: 'FORBIDDEN' }] })
        .call('save_usage_alert', { threshold_pct: 80 })).error;
    assert.match(m403.message, /^FORBIDDEN: .*Manage usage alerts/);

    const dup = (await api({ 'POST /api/v1/iam/usage/alerts': [409, { rc: 'DUPLICATE_THRESHOLD' }] })
        .call('save_usage_alert', { threshold_pct: 80 })).error;
    assert.match(dup.message, /^DUPLICATE_THRESHOLD: .*list_usage_alerts/);

    const exceeds = (await api({
        'POST /api/v1/iam/apikeys': [403, { rc: 'EXCEEDS_KEY', errors: ['allowed_scopes:usage.read'] }],
    }).call('create_api_key', { name: 'x', allowed_scopes: ['usage.read'] })).error;
    assert.equal(exceeds.kind, 'forbidden');
    assert.deepEqual(exceeds.errors, ['allowed_scopes:usage.read']);
    assert.match(exceeds.message, /^EXCEEDS_KEY: .*calling key allows/);

    const limit = (await api({ 'POST /api/v1/iam/apikeys': [409, { rc: 'LIMIT_REACHED' }] })
        .call('create_api_key', { name: 'x', allowed_scopes: ['ip.lookup'] })).error;
    assert.match(limit.message, /^LIMIT_REACHED: .*50 keys/);

    const soon = (await api({
        'GET /api/v1/iam/usage': [429, { rc: 'TOO_SOON', retry_after: new Date(Date.now() + 30_000).toISOString() }],
    }).call('usage_series')).error;
    assert.equal(soon.kind, 'rate_limited');
    assert.match(soon.message, /^TOO_SOON: /);
    assert.ok(soon.retry_after_seconds > 20 && soon.retry_after_seconds <= 30);
});

test('a mutating call whose answer was lost is not offered for a retry, while reads are', async () => {
    const down = api({}, [502, {}]);
    for (const [name, args, where] of [
        ['save_usage_alert', { threshold_pct: 80 }, /list_usage_alerts/],
        ['delete_usage_alert', { id: ID }, /list_usage_alerts/],
        ['create_api_key', { name: 'x', allowed_scopes: ['ip.lookup'] }, /app\.internetdata\.io\/api\/keys/],
        ['rotate_api_key', {}, /my_entitlement.*app\.internetdata\.io\/api\/keys/],
        ['revoke_api_key', {}, /my_entitlement/],
    ]) {
        const { error } = await down.call(name, args);
        assert.deepEqual([error.kind, error.retryable], ['server_error', false], name);
        assert.match(error.message, where, name);
    }
    for (const [name, args] of [
        ['usage_series', {}],
        ['usage_top', { by: 'status' }],
        ['list_usage_alerts', {}],
        ['list_plans', {}],
    ]) {
        const { error } = await down.call(name, args);
        assert.deepEqual([error.kind, error.retryable], ['server_error', true], name);
    }
});
