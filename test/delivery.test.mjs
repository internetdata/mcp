// The delivery tools: what each asks the API for, and what a model reads back.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { InternetData } from '@internetdata/internetdata';

import { createTools } from '../dist/index.js';

const spec = JSON.parse(readFileSync(new URL('../spec/openapi.json', import.meta.url), 'utf8'));

const NAMES = [
    'list_deliveries', 'delivery_history', 'save_delivery', 'test_delivery', 'control_delivery', 'delete_delivery',
    'delivery_secret',
];
const READ_ONLY = ['list_deliveries', 'delivery_history'];

const ID = '3f1f2f0e-8f55-4a51-9d0e-0c8b8a1f6b10';
const BASE = '/api/v1/iam/delivery';
const NOW = '2026-12-30T07:00:00Z';

const DESTINATION = {
    id: ID, kind: 's3', name: 'Lake', state: 'draft', next: 'test', target: 's3://acme-data/ip',
    config: { bucket: 'acme-data', region: 'us-east-1', roleArn: 'arn:aws:iam::1:role/x', prefix: 'ip' },
    mode: 'mirror', retention_days: null,
    files: [{ dataset_id: 'tor_ip_v1', format: 'csvgz', build: null, sha256: null, path: null, delivered: null }],
    host_key_fingerprints: [], paused_reason: null, failing_since: null, last_error: null, last_success: null,
    verified: null, set_up_by: { type: 'apikey', id: 'k1', name: 'agent' }, created: NOW, updated: NOW,
};
const SETUP = { external_id: 'x-1', trust_policy: { Version: '2012-10-17', Statement: [{ Effect: 'Allow' }] } };
const RESULT = { rc: 'SUCCESS', destination: DESTINATION, setup: SETUP };
const LIMITS = { s3_compatible: { max: 1, used: 0 }, s3: { max: 1, used: 1 } };
const ATTEMPT = {
    id: 'a1', destination_id: ID, destination_name: 'Lake', kind: 's3', dataset_id: 'tor_ip_v1', format: 'csvgz',
    build: '2026-12-30', outcome: 'failed', trigger: 'release', error_code: 'ACCESS_DENIED', error: 'no', bytes: null,
    duration_ms: 12, created: NOW,
};
const EVENT = {
    id: 'e1', msg_id: 'msg_1', event_type: 'database.updated', dataset: 'tor_ip_v1', status_code: 500, status: 2,
    response: 'oops', created: NOW,
};

// Answers by method and path, and keeps what was asked.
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
    const tools = new Map(createTools({ client: client, deliveries: true }).map((d) => [d.tool.name, d]));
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

test('the delivery tools are offered only where a transport asks for them', () => {
    const client = new InternetData({ apiKey: 'k' });
    const without = createTools({ client: client }).map((d) => d.tool.name);
    const added = createTools({ client: client, deliveries: true }).map((d) => d.tool.name);
    const viaAccount = createTools({ client: client, account: true }).map((d) => d.tool.name);
    const disabled = createTools({ client: client, account: false, deliveries: true }).map((d) => d.tool.name);
    for (const name of NAMES) {
        assert.equal(without.includes(name), false, name);
        assert.equal(disabled.includes(name), false, name);
        assert.equal(added.includes(name), true, name);
        assert.equal(viaAccount.includes(name), true, name);
    }
});

test('deliverySecrets off omits delivery_secret and strips signing_secret from save_delivery', async () => {
    const fetch = async () => new Response(JSON.stringify({ ...RESULT, signing_secret: 'whsec_1' }), {
        status: 201, headers: { 'content-type': 'application/json' },
    });
    const client = new InternetData({ apiKey: 'k', retries: 0, fetch: fetch });
    const hosted = createTools({ client: client, account: { deliveries: true } });
    const names = hosted.map((d) => d.tool.name);
    for (const name of NAMES.filter((n) => n !== 'delivery_secret')) {
        assert.equal(names.includes(name), true, name);
    }
    assert.equal(names.includes('delivery_secret'), false);

    // deliverySecrets alone cannot register delivery tools without deliveries: true.
    const orphan = createTools({ client: client, account: { deliverySecrets: true } }).map((d) => d.tool.name);
    assert.equal(orphan.includes('delivery_secret'), false);

    const save = hosted.find((d) => d.tool.name === 'save_delivery');
    const out = await save.handler({ kind: 'webhook', name: 'Hook', config: { url: 'https://example.com/h' } });
    assert.equal(out.isError, undefined);
    assert.deepEqual(out.structuredContent, { destination: DESTINATION, setup: SETUP });
    assert.equal('signing_secret' in out.structuredContent, false);
    assert.doesNotMatch(out.content[0].text, /whsec_1/);
});

test('each says by its hints whether it changes anything, and by its words that a change is asked for first', () => {
    const { tools } = api({});
    for (const name of NAMES) {
        const { tool } = tools.get(name);
        assert.ok(tool.title);
        assert.equal(tool.annotations.title, tool.title, name);
        assert.equal(tool.annotations.readOnlyHint, READ_ONLY.includes(name), name);
        assert.equal(typeof tool.annotations.destructiveHint, 'boolean', name);
        assert.equal(typeof tool.annotations.openWorldHint, 'boolean', name);
        assert.equal(tool.inputSchema.additionalProperties, false, name);
        assert.doesNotMatch(JSON.stringify(tool.outputSchema), /"nullable"|"enum"/, name);
        assert.ok(tool.description.length < 2000, `${name}: a client cuts a longer description`);
    }
    for (const name of ['save_delivery', 'control_delivery', 'delete_delivery', 'delivery_secret']) {
        assert.match(tools.get(name).tool.description, /changes the organization's account.*\byes\b/s, name);
    }
    for (const name of ['save_delivery', 'control_delivery', 'delete_delivery', 'delivery_secret']) {
        assert.equal(tools.get(name).tool.annotations.destructiveHint, true, name);
    }
    for (const name of ['save_delivery', 'delivery_secret']) {
        assert.match(tools.get(name).tool.description, /stays? in this conversation/, name);
    }
});

test('what a destination is saved with is what the spec takes', () => {
    const { properties } = api({}).tools.get('save_delivery').tool.inputSchema;
    const { DeliveryCreateRequest: create, DeliveryUpdateRequest: update, DeliveryMode: mode } = spec.components.schemas;
    assert.deepEqual(Object.keys(properties).sort(),
        [...new Set(['id', ...Object.keys(create.properties), ...Object.keys(update.properties)])].sort());
    assert.deepEqual(properties.kind.enum, create.properties.kind.enum);
    assert.deepEqual(properties.mode.enum, mode.enum);
    assert.equal(properties.name.maxLength, create.properties.name.maxLength);
});

test('list_deliveries answers all of them with their limits, or one with its setup', async () => {
    const { call, asked } = api({
        [`GET ${BASE}/destinations`]: [200, { rc: 'SUCCESS', destinations: [DESTINATION], limits: LIMITS }],
        [`GET ${BASE}/destinations/${ID}`]: [200, RESULT],
    });
    assert.deepEqual(await call('list_deliveries'), { destinations: [DESTINATION], limits: LIMITS });
    assert.deepEqual(await call('list_deliveries', { id: ID }), { destinations: [DESTINATION], setup: SETUP });
    assert.equal(asked.length, 2);
});

test('save_delivery adds one, and hands back its setup and a webhook\'s secret whole', async () => {
    const { call, asked } = api({ [`POST ${BASE}/destinations`]: [201, { ...RESULT, signing_secret: 'whsec_1' }] });
    const saved = await call('save_delivery', {
        kind: 's3', name: 'Lake', config: { bucket: 'acme-data', roleArn: 'arn' }, retention_days: null, mode: 'archive',
        files: [{ dataset_id: 'tor_ip_v1', format: 'csvgz' }],
    });
    assert.deepEqual(saved, { destination: DESTINATION, setup: SETUP, signing_secret: 'whsec_1' });
    assert.deepEqual(asked[0].body, {
        kind: 's3', name: 'Lake', config: { bucket: 'acme-data', roleArn: 'arn' }, retention_days: null, mode: 'archive',
        files: [{ dataset_id: 'tor_ip_v1', format: 'csvgz' }],
    });
});

test('save_delivery with an id changes that one, and sends only what was given', async () => {
    const { call, asked } = api({ [`PUT ${BASE}/destinations/${ID}`]: [200, RESULT] });
    await call('save_delivery', { id: ID, sas_url: 'https://a.blob.core.windows.net/c?sig=x' });
    await call('save_delivery', { id: ID, name: 'New', reset_host_key: true });
    assert.deepEqual(asked.map((a) => a.body),
        [{ sas_url: 'https://a.blob.core.windows.net/c?sig=x' }, { name: 'New', reset_host_key: true }]);
});

test('arguments that contradict each other are refused before the API is asked', async () => {
    const { call, asked } = api({});
    for (const [name, args, field] of [
        ['save_delivery', { name: 'x' }, 'kind'],
        ['save_delivery', { kind: 's3' }, 'name'],
        ['save_delivery', { id: ID, kind: 's3', name: 'x' }, 'kind'],
        ['save_delivery', { id: ID }, 'id'],
        ['save_delivery', { kind: 'sftp', name: 'x', reset_host_key: true }, 'reset_host_key'],
        ['save_delivery', { kind: 'gcs', name: 'x', bucket: 'y' }, 'bucket'],
        ['control_delivery', { id: ID, action: 'resend_event' }, 'msg_id'],
        ['control_delivery', { id: ID, action: 'pause', msg_id: 'msg_1' }, 'msg_id'],
        ['delivery_history', { webhook_events: true }, 'id'],
        ['delivery_history', { id: ID, before: 'x' }, 'before'],
        ['delivery_history', { id: ID, webhook_events: true, page: 2 }, 'page'],
        ['delete_delivery', { id: '..' }, 'id'],
        ['list_deliveries', { kind: 's3' }, 'kind'],
        ['test_delivery', { id: ID, full: true }, 'full'],
        ['delivery_secret', { id: ID, action: 'rotate' }, 'action'],
    ]) {
        const { error } = await call(name, args);
        assert.equal(error?.kind, 'invalid_argument', `${name} ${JSON.stringify(args)}`);
        assert.match(error.message, new RegExp(`\\b${field}\\b`), `${name} ${JSON.stringify(args)}`);
    }
    assert.deepEqual(asked, []);
});

test('a credential is never repeated in a refusal', async () => {
    const { call } = api({ [`POST ${BASE}/destinations`]: [400, { rc: 'INVALID', errors: ['secret:BAD_KEY'] }] });
    const secret = { accessKeyId: 'AKIA', secretAccessKey: 'hunter2' };
    for (const args of [
        { name: 'x', secret: secret, sas_url: 'hunter2' },
        { kind: 's3_compatible', name: 'x', secret: { ...secret, more: { deep: 'hunter2' } } },
        { kind: 's3_compatible', name: 'x', secret: secret },
    ]) {
        const { error } = await call('save_delivery', args);
        assert.ok(error);
        assert.doesNotMatch(JSON.stringify(error), /hunter2/);
    }
});

test('a test that did not pass is an answer that names the step', async () => {
    const failed = { ok: false, steps: [{ step: 'write', ok: false, code: 'ACCESS_DENIED', detail: 'no' }] };
    const { call } = api({ [`POST ${BASE}/destinations/${ID}/test`]: [200, { rc: 'SUCCESS', ...failed }] });
    assert.deepEqual(await call('test_delivery', { id: ID }), failed);
});

// The API may take 90 seconds, and a client gives a silent call one minute.
test('a long test tells a caller that asked for progress that it goes on', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    let answer;
    const client = { delivery: { test: () => new Promise((resolve) => {
        answer = resolve;
    }) } };
    const def = createTools({ client: client, deliveries: true }).find((d) => d.tool.name === 'test_delivery');
    const told = [];
    const running = def.handler({ id: ID }, { params: {}, ctx: { mcpReq: {
        _meta: { progressToken: 7 }, notify: async (n) => {
            told.push(n);
        },
    } } });
    t.mock.timers.tick(20_000);
    answer({ ok: true, steps: [] });
    assert.deepEqual((await running).structuredContent, { ok: true, steps: [] });
    t.mock.timers.tick(20_000);
    assert.deepEqual(told.map((n) => [n.method, n.params]), [
        ['notifications/progress', { progressToken: 7, progress: 1 }],
        ['notifications/progress', { progressToken: 7, progress: 2 }],
    ]);
});

test('control_delivery makes the call its action names', async () => {
    const at = `${BASE}/destinations/${ID}`;
    const { call, asked } = api({
        [`POST ${at}/activate`]: [200, RESULT], [`POST ${at}/pause`]: [200, RESULT], [`POST ${at}/resume`]: [200, RESULT],
        [`POST ${at}/deliver`]: [200, { rc: 'SUCCESS', due: 2 }],
        [`POST ${at}/webhook-attempts/msg_1/resend`]: [200, { rc: 'SUCCESS' }],
    });
    for (const action of ['activate', 'pause', 'resume']) {
        assert.deepEqual(await call('control_delivery', { id: ID, action: action }),
            { action: action, destination: DESTINATION });
    }
    for (const action of ['send_changed', 'send_all']) {
        assert.deepEqual(await call('control_delivery', { id: ID, action: action }), { action: action, due: 2 });
    }
    assert.deepEqual(await call('control_delivery', { id: ID, action: 'resend_event', msg_id: 'msg_1' }),
        { action: 'resend_event' });
    assert.deepEqual(asked.map((a) => a.call.slice(`POST ${at}/`.length)),
        ['activate', 'pause', 'resume', 'deliver', 'deliver', 'webhook-attempts/msg_1/resend']);
    assert.deepEqual(asked.slice(3, 5).map((a) => a.body), [{ full: false }, { full: true }]);
});

test('delivery_history reads attempts by page, and a webhook\'s events from where the last answer ended', async () => {
    const { call, asked } = api({
        [`GET ${BASE}/history`]: [200, { rc: 'SUCCESS', total: 1, attempts: [ATTEMPT] }],
        [`GET ${BASE}/destinations/${ID}/history`]: [200, { rc: 'SUCCESS', total: 0, attempts: [] }],
        [`GET ${BASE}/destinations/${ID}/webhook-attempts`]: [200, { rc: 'SUCCESS', attempts: [EVENT], next: null }],
    });
    assert.deepEqual(await call('delivery_history'), { total: 1, attempts: [ATTEMPT] });
    assert.deepEqual(await call('delivery_history', { id: ID, page: 2, limit: 5 }), { total: 0, attempts: [] });
    assert.deepEqual(await call('delivery_history', { id: ID, webhook_events: true, before: 'it' }),
        { events: [EVENT], next: null });
    assert.deepEqual(asked.map((a) => a.call), [
        `GET ${BASE}/history?page_size=25`,
        `GET ${BASE}/destinations/${ID}/history?page=2&page_size=5`,
        `GET ${BASE}/destinations/${ID}/webhook-attempts?limit=25&iterator=it`,
    ]);
});

test('a rotated secret the API could not read back is read, never rotated again', async () => {
    const at = `${BASE}/destinations/${ID}/secret`;
    const { call, asked } = api({
        [`POST ${at}/rotate`]: [200, { rc: 'SUCCESS' }], [`GET ${at}`]: [200, { rc: 'SUCCESS', secret: 'whsec_2' }],
        [`DELETE ${BASE}/destinations/${ID}`]: [200, { rc: 'SUCCESS' }],
    });
    assert.deepEqual(await call('delivery_secret', { id: ID, rotate: true }), { signing_secret: 'whsec_2' });
    assert.deepEqual(await call('delivery_secret', { id: ID }), { signing_secret: 'whsec_2' });
    assert.deepEqual(await call('delete_delivery', { id: ID }), { deleted: ID });
    assert.deepEqual(asked.map((a) => a.call.split(' ')[0]), ['POST', 'GET', 'GET', 'DELETE']);
});

test('a rate-limited follow-up read after rotation is never offered as a retry of rotate', async () => {
    const at = `${BASE}/destinations/${ID}/secret`;
    const fetch = async (request) => {
        const url = new URL(request.url);
        if (request.method === 'POST' && url.pathname === `${at}/rotate`) {
            return new Response(JSON.stringify({ rc: 'SUCCESS' }), {
                status: 200, headers: { 'content-type': 'application/json' },
            });
        }
        return new Response(JSON.stringify({ rc: 'RATE_LIMITED' }), {
            status: 429, headers: { 'content-type': 'application/json', 'retry-after': '30' },
        });
    };
    const client = new InternetData({ apiKey: 'k', retries: 0, fetch: fetch });
    const tool = createTools({ client: client, deliveries: true }).find((d) => d.tool.name === 'delivery_secret');
    const out = await tool.handler({ id: ID, rotate: true });
    assert.equal(out.isError, true);
    const { error } = JSON.parse(out.content[0].text);
    assert.equal(error.kind, 'rate_limited');
    assert.equal(error.retryable, false);
    assert.equal(error.retry_after_seconds, 30);
    assert.match(error.message, /was rotated.*without `rotate`/s);
});

test('a refusal says what to do about it, with what the API named', async () => {
    const refusing = (status, body) => api({ [`POST ${BASE}/destinations`]: [status, body] })
        .call('save_delivery', { kind: 'gcs', name: 'x' }).then((r) => r.error);
    const forbidden = await refusing(403, { rc: 'FORBIDDEN' });
    assert.equal(forbidden.kind, 'forbidden');
    assert.match(forbidden.message, /^FORBIDDEN: .*app\.internetdata\.io\/api\/keys.*Manage database delivery/);
    const invalid = await refusing(400, { rc: 'INVALID', errors: ['bucket:BAD_BUCKET'] });
    assert.deepEqual([invalid.errors, invalid.retryable], [['bucket:BAD_BUCKET'], false]);
    assert.equal((await refusing(409, { rc: 'LIMIT_REACHED', limit: 1 })).limit, 1);
    const soon = await refusing(429, { rc: 'TOO_SOON', retry_after: new Date(Date.now() + 600_000).toISOString() });
    assert.equal(soon.kind, 'rate_limited');
    assert.ok(soon.retry_after_seconds > 590 && soon.retry_after_seconds <= 600);
    assert.equal((await refusing(409, { rc: 'constructor' })).message, 'constructor');
});

// The caller may have been cut off after the change was made, and a model retries what says it can be retried.
test('a change whose answer never came is not offered for a retry, and a read is', async () => {
    const down = api({
        [`POST ${BASE}/destinations`]: [502, {}], [`GET ${BASE}/destinations`]: [502, {}],
    });
    const failing = api({}, [502, {}]);
    const { error: change } = await down.call('save_delivery', { kind: 'gcs', name: 'x' });
    assert.deepEqual([change.kind, change.retryable], ['server_error', false]);
    assert.match(change.message, /list_deliveries/);
    for (const [name, args, where] of [
        ['control_delivery', { id: ID, action: 'resend_event', msg_id: 'msg_1' }, /delivery_history.*webhook_events/],
        ['test_delivery', { id: ID }, /delivery_history/],
        ['delivery_secret', { id: ID, rotate: true }, /without `rotate`/],
    ]) {
        const { error } = await failing.call(name, args);
        assert.equal(error.retryable, false, name);
        assert.match(error.message, where, name);
    }
    assert.equal((await failing.call('delivery_secret', { id: ID })).error.retryable, true, 'it only reads');
    const { error: read } = await down.call('list_deliveries');
    assert.deepEqual([read.kind, read.retryable], ['server_error', true]);
});
