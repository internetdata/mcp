// Exercises the PUBLISHED server, spawned the way a client spawns it, against
// the staging API.
//
// The unit suite stubs the network, so it cannot see what matters most here:
// that a lookup's coverage note matches what the API really served, and that the
// IDs a model reads out of `list_databases` are the IDs the other tools actually
// accept. Everything below is derived from the live answers - a hardcoded
// database ID turns a license change into a red build that says nothing about
// the server.

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

import { skipForNoKey, stagingKey } from '../lib/key.mjs';

const BASE_URL = 'https://api-staging.internetdata.io';
const TOOL_NAMES = [
    'lookup_ip', 'lookup_ips', 'lookup_asn', 'lookup_asns', 'lookup_domain', 'lookup_domains', 'my_entitlement',
    'list_databases', 'database_metadata', 'database_checksum', 'list_downloads', 'list_deliveries', 'delivery_history',
    'save_delivery', 'test_delivery', 'control_delivery', 'delete_delivery', 'delivery_secret', 'usage_series',
    'usage_top', 'list_usage_alerts', 'save_usage_alert', 'delete_usage_alert', 'create_api_key', 'rotate_api_key',
    'revoke_api_key', 'list_plans',
];

// What each of these changes is the organization's account, or its storage.
const CHANGES = [
    'save_delivery', 'test_delivery', 'control_delivery', 'delete_delivery', 'delivery_secret',
    'save_usage_alert', 'delete_usage_alert', 'create_api_key', 'rotate_api_key', 'revoke_api_key',
];

// One of each kind of lookup, the spec's own examples.
const LOOKUPS = [
    ['lookup_ip', { ip: '146.70.116.130' }],
    ['lookup_asn', { asn: 9009 }],
    ['lookup_domain', { domain: 'example.com' }],
];

const NO_KEY = skipForNoKey();

// Through the export map's own `./package.json` entry, as the runner installed it.
const INSTALLED_VERSION = createRequire(import.meta.url)('internetdata-mcp/package.json').version;

async function connect({ withKey = true } = {}) {
    const transport = new StdioClientTransport({
        command: 'npx',
        args: ['-y', 'internetdata-mcp'],
        env: {
            ...process.env,
            INTERNETDATA_BASE_URL: BASE_URL,
            INTERNETDATA_API_KEY: withKey ? stagingKey() : '',
        },
    });
    const client = new Client({ name: 'integration', version: '0' });
    await client.connect(transport);
    return client;
}

async function withClient(fn, opts) {
    const client = await connect(opts);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

function structured(out) {
    assert.notEqual(out.isError, true, `tool failed: ${out.content?.[0]?.text}`);
    return out.structuredContent;
}

// Needs no credential: the package resolves, the `bin` runs, and the manifest
// is what this version claims. A broken `files` list fails here and nowhere else.
test('the server starts and lists its tools', async () => {
    await withClient(async (client) => {
        // npx resolves the installed copy, and a server that is anything else -
        // one npx fetched for itself, or an older one on the PATH - says so here.
        assert.equal(client.getServerVersion()?.version, INSTALLED_VERSION,
            'the server npx started is not the version the runner installed');
        const { tools } = await client.listTools();
        assert.deepEqual(tools.map((t) => t.name), TOOL_NAMES);
        assert.ok(!tools.some((t) => t.name.includes('download') && t.name !== 'list_downloads'));
        for (const t of tools) {
            assert.equal(t.annotations.readOnlyHint, !CHANGES.includes(t.name), `${t.name}: readOnlyHint`);
        }
    }, { withKey: false });
});

// The relation, not the counts: whatever the plan, a member the note calls included
// came back and one it calls not included did not. Pinning which fields the free plan
// answers would turn a pricing change into a red build.
test('a lookup without a key answers, and its coverage matches what came back', async () => {
    await withClient(async (client) => {
        for (const [name, args] of LOOKUPS) {
            const { result, coverage } = structured(await client.callTool({ name: name, arguments: args }));
            assertCoverageMatches(name, result, coverage);
            assert.ok(coverage.not_included.length > 0, `${name}: no key covered every field`);
        }
    }, { withKey: false });
});

test('a bogon is answered locally, and says so', async () => {
    await withClient(async (client) => {
        const { result, coverage } = structured(
            await client.callTool({ name: 'lookup_ip', arguments: { ip: '10.0.0.1' } }));
        assert.equal(result.is_bogon, true);
        assert.match(coverage.note, /answered locally/);
    }, { withKey: false });
});

test('a lookup with the key matches its coverage too', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        for (const [name, args] of LOOKUPS) {
            const out = await client.callTool({ name: name, arguments: args });
            // Past its organization's quota the API refuses a key's lookup, and the tool returns
            // that as an error with no answer in it.
            if (out.isError) {
                const body = JSON.parse(out.content[0].text);
                assert.equal(body.error.kind, 'quota_exceeded', `${name}: ${body.error.message}`);
                assert.equal(body.result, undefined, `${name}: a refused lookup carries no answer`);
                continue;
            }
            const { result, coverage } = structured(out);
            assertCoverageMatches(name, result, coverage);
            assert.notEqual(result.cap_reached, true, `${name}: a capped answer is an error, never a result`);
        }
        const { entitlement } = structured(await client.callTool({ name: 'my_entitlement', arguments: {} }));
        assert.equal(typeof entitlement.plan.tier, 'string');
    });
});

// Whatever the key's plan answers of a list, each entry is accounted for once: a row, or an unanswered one.
test('a list of each kind is answered with a row or a reason for every entry', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        const ips = ['146.70.116.130', '9.9.9.9', '10.0.0.1'];
        const list = structured(await client.callTool({ name: 'lookup_ips', arguments: { ips: ips } }));
        assert.equal(list.checked + list.unanswered, ips.length);
        assert.equal(list.rows.length, list.checked);
        assert.equal(Object.values(list.counts).reduce((a, b) => a + b, 0), list.flagged);
        for (const [name, args] of [
            ['lookup_asns', { asns: [9009, 15169] }], ['lookup_domains', { domains: ['example.com', 'iana.org'] }],
        ]) {
            const { rows, columns, errors = [] } = structured(await client.callTool({ name: name, arguments: args }));
            assert.equal(rows.length + errors.reduce((n, e) => n + e.count, 0), 2, name);
            assert.ok(rows.every((r) => r.length === columns.length), `${name}: a cell for every column`);
        }
    });
});

// Every database endpoint is authenticated, so this is what a keyless caller sees.
// It has to be a readable tool error the model can act on, not a crashed server.
test('no key gets a readable refusal, not a crash', async () => {
    await withClient(async (client) => {
        const out = await client.callTool({ name: 'list_databases', arguments: {} });
        assert.equal(out.isError, true);
        assert.equal(out.structuredContent, undefined,
            'an error must not be validated against the outputSchema');
        assert.equal(JSON.parse(out.content[0].text).error.kind, 'unauthorized');
    }, { withKey: false });
});

test('the catalog answers what this key is entitled to see', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        const { databases } = structured(
            await client.callTool({ name: 'list_databases', arguments: {} }));

        assert.ok(databases.length > 0, 'the staging catalog is empty');
        for (const db of databases) {
            assert.equal(typeof db.base, 'string');
            assert.ok(['licensed', 'expired', 'unlicensed'].includes(db.standing),
                `${db.base} carries standing ${db.standing}`);
            assert.ok(Array.isArray(db.versions) && db.versions.length > 0,
                `${db.base} carries no versions`);
        }
    });
});

// The trap the tool descriptions exist to close, checked against the real API
// rather than a fixture: the versioned ID works and the base ID does not, so a
// description that stopped saying so would be a silent regression.
test('a versioned ID is accepted where the base ID is refused', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        const { databases } = structured(
            await client.callTool({ name: 'list_databases', arguments: { detail: 'full' } }));
        const family = databases.find((db) => db.standing === 'licensed');
        if (family === undefined) {
            return;
        }
        const version = family.versions[family.versions.length - 1];

        const meta = structured(await client.callTool({
            name: 'database_metadata', arguments: { dataset_id: version.id },
        }));
        assert.equal(meta.id, version.id, 'metadata must answer at the top level, not wrapped');
        assert.equal(typeof meta.entries, 'number');
        assert.ok(version.formats.every((f) => typeof meta.size[f] === 'number'),
            `${version.id} publishes a format with no size`);

        const refused = await client.callTool({
            name: 'database_metadata', arguments: { dataset_id: family.base },
        });
        assert.equal(refused.isError, true, `the base ID ${family.base} was accepted`);
    });
});

test('checksums come back nested, for a real licensed build', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        const { databases } = structured(
            await client.callTool({ name: 'list_databases', arguments: { detail: 'full' } }));
        const family = databases.find((db) => db.standing === 'licensed');
        if (family === undefined) {
            return;
        }
        const version = family.versions[family.versions.length - 1];

        const out = structured(await client.callTool({
            name: 'database_checksum',
            arguments: { dataset_id: version.id, format: version.formats[0] },
        }));
        assert.equal(out.sha256, undefined, 'digests must stay under `checksums`');
        assert.equal(typeof out.checksums.sha256, 'string');
        assert.equal(out.checksums.sha256.length, 64);
    });
});

// Bounded server-side at 200 however large a limit is asked for, which is what
// the tool description promises a model.
test('the download history is this org\'s own and stays bounded', { skip: NO_KEY }, async () => {
    await withClient(async (client) => {
        const { downloads } = structured(await client.callTool({
            name: 'list_downloads', arguments: { limit: 200 },
        }));
        assert.ok(Array.isArray(downloads));
        assert.ok(downloads.length <= 200, `the API returned ${downloads.length} rows`);
        for (const d of downloads) {
            assert.equal(typeof d.dataset_id, 'string');
            assert.ok(['ok', 'unauthorized', 'denied', 'expired', 'unknown', 'unavailable']
                .includes(d.outcome), `unexpected outcome ${d.outcome}`);
        }

        const over = await client.callTool({ name: 'list_downloads', arguments: { limit: 201 } });
        assert.equal(over.isError, true, 'over the published cap must be refused here, not clamped');
    });
});

function assertCoverageMatches(name, result, coverage) {
    for (const m of coverage.included) {
        assert.ok(carries(result, m), `${name}: ${m} claimed as included but absent from the result`);
    }
    for (const m of coverage.not_included) {
        assert.ok(!carries(result, m), `${name}: ${m} claimed as not included but present`);
    }
    assert.ok(coverage.note.length > 0, `${name}: no note`);
}

// Whether an answer carries a member, `location.city` naming one inside `location`.
function carries(result, member) {
    const [outer, inner] = member.split('.');
    return Object.hasOwn(result, outer) && (inner === undefined || Object.hasOwn(result[outer], inner));
}
