// The short answers: what a list, a big domain and the catalog say of themselves within what an assistant reads.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { InternetData } from '@internetdata/internetdata';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

import {
    createTools, KINDS, LIST_ROWS_SHOWN, rangeOf, rowOf, shortList, TRAITS,
} from '../dist/index.js';

// Claude Code files a longer text answer away instead of showing it to the model.
const CLAUDE_CODE_LIMIT = 50_000;

const data = JSON.parse(readFileSync(new URL('../testdata/testdata.json', import.meta.url), 'utf8'));
const caseBody = (name) => data.lookup.find((c) => c.name === name).body;
const FREE = caseBody('free-answer');

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);

function toolsOver(fetchImpl) {
    const client = new InternetData({ apiKey: 'k', cache: false, fetch: fetchImpl });
    return new Map(createTools({ client: client }).map((d) => [d.tool.name, d]));
}

function json(body, status = 200) {
    return new Response(JSON.stringify(body), { status: status, headers: { 'content-type': 'application/json' } });
}

// A batch answered from `answers`, an address missing there refused as text that is none.
function batchOf(answers) {
    return async (input) => {
        const { ips } = JSON.parse(await input.text());
        const known = ips.filter((ip) => ip in answers);
        return json({
            results: Object.fromEntries(known.map((ip) => [ip, { ...FREE, ip: ip, ...answers[ip] }])),
            errors: Object.fromEntries(ips.filter((ip) => !(ip in answers))
                .map((ip) => [ip, { status: 400, error: 'not a valid IP address, AS number or domain' }])),
        });
    };
}

async function shortOf(answers, extra = {}) {
    const def = toolsOver(batchOf(answers)).get('lookup_ips');
    const out = await def.handler({ ips: Object.keys(answers), ...extra });
    assert.equal(out.isError, undefined, out.content[0].text);
    const validate = ajv.compile(def.tool.outputSchema);
    assert.ok(validate(out.structuredContent), ajv.errorsText(validate.errors));
    assert.deepEqual(JSON.parse(out.content[0].text), out.structuredContent, 'the text is the structure');
    return out;
}

const VPN = { is_vpn: true, is_hosting: true, vpn: { provider: 'mullvad', provider_name: 'Mullvad' } };
const RESPROXY = { is_resproxy: true, resproxy: {} };

// A flag the API gains has to be placed: a kind that flags an address, or a trait that doesn't.
test('every flag the spec declares is a kind or a trait', () => {
    const spec = JSON.parse(readFileSync(new URL('../spec/openapi.json', import.meta.url), 'utf8'));
    const flags = Object.keys(spec.components.schemas.LookupResponse.properties)
        .filter((m) => m.startsWith('is_')).map((m) => m.slice(3));
    assert.deepEqual([...KINDS, ...TRAITS].sort(), flags.sort());
});

test('a list answers its totals, a count for each leading kind and a row an address', async () => {
    const { structuredContent: out } = await shortOf({
        '9.9.9.1': {},
        '9.9.9.2': VPN,
        '9.9.9.3': { is_tor: true, is_hosting: true, is_resproxy: true },
        '9.9.9.4': { is_carrier: true },
    });

    assert.equal(Object.keys(out)[0], 'coverage', 'a client that cuts a long answer keeps what was not checked');
    assert.deepEqual([out.checked, out.flagged, out.unanswered], [4, 2, 0]);
    assert.deepEqual(out.counts, { vpn: 1, tor: 1 }, 'each flagged address once, so they add up to `flagged`');
    assert.deepEqual(out.columns, ['ip', 'country', 'asn', 'network', 'kinds', 'provider', 'also']);
    const row = Object.fromEntries(out.rows.map((r) => [r[0], Object.fromEntries(r.map((c, i) => [out.columns[i], c]))]));
    assert.equal(row['9.9.9.2'].kinds, 'vpn+hosting');
    assert.equal(row['9.9.9.2'].provider, 'Mullvad');
    assert.equal(row['9.9.9.3'].kinds, 'tor+resproxy+hosting');
    assert.equal(row['9.9.9.1'].kinds, '');
    assert.equal(row['9.9.9.4'].also, 'carrier', 'a trait flags nothing');
    assert.equal(row['9.9.9.1'].asn, FREE.asn.asn);
    assert.deepEqual(out.rows.slice(0, 2).map((r) => r[0]), ['9.9.9.2', '9.9.9.3'], 'flagged ones first');
    assert.ok(!('results' in out) && !('left_out' in out) && !('errors' in out));
});

// Of iCloud Private Relay's addresses two in three are also hosting and some a proxy, so counting one under
// either would call an iPhone user a server.
test('a relay counts as a relay whatever else it is', () => {
    const row = rowOf('9.9.9.9', { is_relay: true, is_vpn: true, is_hosting: true, is_resproxy: true,
        relay: { provider_name: 'Apple iCloud Private Relay' } });
    assert.equal(row.kinds[0], 'relay');
    assert.equal(row.provider, 'Apple iCloud Private Relay');
});

// Counted under one kind each, a list of VPN addresses on hosting networks has no hosting in it.
test('an address of several kinds is counted under each of them too', async () => {
    const out = (await shortOf({ '9.9.9.1': VPN, '9.9.9.2': VPN, '9.9.9.3': RESPROXY })).structuredContent;
    assert.deepEqual(out.counts, { vpn: 2, resproxy: 1 });
    assert.deepEqual(out.counts_overlapping, { vpn: 2, hosting: 2, resproxy: 1 });
    const alone = (await shortOf({ '9.9.9.3': RESPROXY })).structuredContent;
    assert.ok(!('counts_overlapping' in alone), 'where each is one kind, it would say the same twice');
});

test('an operator the API is not sure of is never given its name alone', () => {
    const ispproxy = (confidence) => rowOf('9.9.9.9', {
        is_ispproxy: true, ispproxy: { provider_name: 'Oxylabs', confidence: confidence },
    }).provider;
    assert.deepEqual(['high', 'medium', 'low'].map(ispproxy), ['Oxylabs', 'Oxylabs (likely)', 'Oxylabs (likely)']);
    const shared = (...confidences) => shortList(confidences.map((c, i) => ({ row: rowOf(`9.9.9.${i}`, {
        is_ispproxy: true, ispproxy: { provider_name: 'Oxylabs', confidence: c },
    }) })), []).shared.providers;
    assert.deepEqual(shared('high', 'medium', 'low'), [['Oxylabs', 3]], 'one operator, however sure of each address');
    assert.deepEqual(shared('medium', 'low'), [['Oxylabs (likely)', 2]]);
    const provider = (bot) => rowOf('9.9.9.9', { is_bot: true, bot: { provider_name: 'Google', ...bot } }).provider;
    assert.equal(provider({ identity: 'verified' }), 'Google');
    assert.equal(provider({ identity: 'spoofed' }), 'Google (spoofed)');
    assert.equal(provider({ identity: 'undeclared', provider_name: '' }), '');
    assert.equal(rowOf('9.9.9.9', { is_bot: true }).provider, '', 'a plan that answers the flag alone names nobody');
});

test('flagged addresses of one range stand together, the most crowded range first', async () => {
    const { structuredContent: out } = await shortOf({
        '9.9.9.1': VPN, '8.1.1.1': RESPROXY, '7.7.7.1': RESPROXY, '9.9.9.200': VPN,
        '7.7.7.2': RESPROXY, '7.7.7.3': RESPROXY, '6.6.6.6': {},
    });
    assert.deepEqual(out.rows.map((r) => r[0]),
        ['7.7.7.1', '7.7.7.2', '7.7.7.3', '9.9.9.1', '9.9.9.200', '8.1.1.1', '6.6.6.6']);
    assert.deepEqual(out.shared.ranges, [['7.7.7.0/24', 3], ['9.9.9.0/24', 2]]);
    assert.deepEqual(out.shared.providers, [['Mullvad', 2]], 'a provider named once is shared by none');
});

test('a range is a /24, or a /64 however the address is written', () => {
    assert.equal(rangeOf('203.0.113.77'), '203.0.113.0/24');
    assert.equal(rangeOf('2a01:4f8:10:20:1::9'), '2a01:4f8:10:20::/64');
    assert.equal(rangeOf('2a01:4f8:10:20::'), rangeOf('2a01:4f8:10:20:0:0:0:1'));
    assert.equal(rangeOf('2a01:4f8::1'), '2a01:4f8:0:0::/64');
    assert.equal(rangeOf('2A01:04F8:0010:0020::9'), rangeOf('2a01:4f8:10:20::1'));
});

// A server that listens on `::` logs every IPv4 visitor this way, and read as IPv6 they all share one /64.
test('an IPv4 visitor a dual-stack server logged is in its own /24', () => {
    assert.equal(rangeOf('::ffff:203.0.113.77'), '203.0.113.0/24');
    assert.equal(rangeOf('::FFFF:cb00:714d'), '203.0.113.0/24');
});

test('a long list is cut at its rows, never its counts, and stays short enough to be read', async () => {
    const answers = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => {
        const long = { asn: { ...FREE.asn, name: 'Stiftung Erneuerbare Freiheit and Partners Networking GmbH' } };
        return [`9.${i >> 8}.${i & 255}.9`, i % 10 === 0 ? { ...VPN, ...long } : long];
    }));
    const out = await shortOf(answers);
    const { checked, flagged, rows, left_out } = out.structuredContent;
    assert.deepEqual([checked, flagged, rows.length], [3000, 300, LIST_ROWS_SHOWN]);
    assert.deepEqual(left_out, { flagged: 50, other: 2700 });
    assert.ok(rows.every((r) => r[4] === 'vpn+hosting'), 'the rows left are the flagged ones');
    assert.ok(out.content[0].text.length < CLAUDE_CODE_LIMIT, `${out.content[0].text.length} characters`);

    const { structuredContent: whole } = await shortOf(answers, { detail: 'rows' });
    assert.equal(whole.rows.length, 3000, 'every address, for a caller that joins them back');
    assert.equal('left_out' in whole, false);
});

test('what stopped an address is said once a reason, however many it stopped', async () => {
    const def = toolsOver(batchOf({ '9.9.9.1': {} })).get('lookup_ips');
    const bad = Array.from({ length: 4000 }, (_, i) => `nope-${i}`);
    const out = await def.handler({ ips: ['9.9.9.1', ...bad] });
    const { checked, unanswered, errors } = out.structuredContent;
    assert.deepEqual([checked, unanswered], [1, 4000]);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].count, 4000);
    assert.equal(errors[0].kind, 'bad_request');
    assert.deepEqual(errors[0].first, bad.slice(0, 10));
    assert.ok(out.content[0].text.length < 5000);

    // Which ones were never checked is what a caller that marks its records has to know.
    const all = await def.handler({ ips: ['9.9.9.1', ...bad], detail: 'rows' });
    assert.deepEqual(all.structuredContent.errors[0].first, bad);
});

test('a reason that names its address is still one reason, and a hundred of them are not spelled out', () => {
    const failed = Array.from({ length: 100 }, (_, i) => ({ address: `9.9.9.${i}`, kind: 'server_error',
        message: `the batch answer did not include 9.9.9.${i}` }));
    assert.deepEqual(shortList([], failed).errors, [{ kind: 'server_error', count: 100,
        message: 'the batch answer did not include the address', first: failed.slice(0, 10).map((f) => f.address) }]);
    const each = failed.map((f, i) => ({ ...f, message: `fault ${i}` }));
    const { errors } = shortList([], each);
    assert.equal(errors.length, 10);
    assert.equal(errors.reduce((n, e) => n + e.count, 0), 100);
});

test('agents add a cell each and a count of the verdicts', async () => {
    const { structuredContent: out } = await shortOf({
        '66.249.66.1': { user_agent: { agent: 'Googlebot', kind: 'bot', verdict: 'verified' } },
        '9.9.9.9': { user_agent: { agent: 'Googlebot', kind: 'bot', verdict: 'spoofed' } },
        '9.9.9.8': {},
    }, { user_agents: { '66.249.66.1': 'Googlebot/2.1', '9.9.9.9': 'Googlebot/2.1' } });
    assert.equal(out.columns.at(-1), 'agent');
    assert.deepEqual(out.agents, { verified: 1, spoofed: 1 });
    // Nothing flags a forged crawler's address, and a long list's cut takes the unflagged ones.
    assert.deepEqual(out.rows.map((r) => r.at(-1)), ['spoofed Googlebot', 'verified Googlebot', '']);
});

test('the whole answer of a list keeps its totals and drops its rows', async () => {
    const { structuredContent: out } = await shortOf({ '9.9.9.1': {}, '9.9.9.2': VPN }, { detail: 'full' });
    assert.deepEqual(Object.keys(out),
        ['coverage', 'checked', 'flagged', 'unanswered', 'counts', 'counts_overlapping', 'results']);
    assert.equal(out.results['9.9.9.2'].vpn.provider_name, 'Mullvad');
});

test('a record of the caller\'s own leads its row', () => {
    const out = shortList([{ row: rowOf('9.9.9.9', VPN), lead: [7, 'dana@example.org'] }], [],
        { leadColumns: ['n', 'who'] });
    assert.deepEqual(out.columns.slice(0, 3), ['n', 'who', 'ip']);
    assert.deepEqual(out.rows[0].slice(0, 3), [7, 'dana@example.org', '9.9.9.9']);
});

test('lookup_domain cuts every long list and counts it', async () => {
    const paid = caseBody('domain-paid-answer');
    const ranges = Array.from({ length: 688 }, (_, i) => ({ ...paid.ip_ranges.ranges[0], range: `10.${i >> 8}.${i & 255}.0/24` }));
    const big = { ...paid, ip_ranges: { ...paid.ip_ranges, total: 5000, ranges: ranges } };
    const def = toolsOver(async () => json(big)).get('lookup_domain');
    const out = await def.handler({ domain: 'example.com' });
    const { result, truncated } = out.structuredContent;
    assert.deepEqual(result.ip_ranges.ranges, ranges.slice(0, 25));
    // The API cuts this list itself, and says beside it how many there are.
    assert.deepEqual(truncated['ip_ranges.ranges'], { shown: 25, total: 5000 });
    assert.match(truncated.note, /GET \/domain\/example\.com returns more of each/);
    const validate = ajv.compile(def.tool.outputSchema);
    assert.ok(validate(out.structuredContent), ajv.errorsText(validate.errors));

    const small = await toolsOver(async () => json(paid)).get('lookup_domain').handler({ domain: 'example.com' });
    assert.deepEqual(Object.keys(small.structuredContent), ['coverage', 'result'], 'a small one answers whole');
});

for (const [name, arg, path, free, paid, items] of [
    ['lookup_asns', 'asns', '/asn/', 'asn-free-answer', 'asn-paid-answer', [64500, 64501, 64500]],
    ['lookup_domains', 'domains', '/domain/', 'domain-free-answer', 'domain-paid-answer', ['a.com', 'b.com', ' A.com.']],
]) {
    test(`${name} answers a row each, asks for each once, and keeps one's failure from the rest`, async () => {
        for (const [plan, body] of [['free', caseBody(free)], ['paid', caseBody(paid)]]) {
            const asked = [];
            const def = toolsOver(async (input) => {
                const { pathname } = new URL(input.url);
                asked.push(pathname);
                return pathname === `${path}${items[1]}` ? json({ error: 'no' }, 400) : json(body);
            }).get(name);
            const out = await def.handler({ [arg]: items });
            assert.equal(out.isError, undefined, out.content[0].text);
            const { coverage, columns, rows, errors } = out.structuredContent;
            assert.deepEqual(asked.sort(), [`${path}${items[0]}`, `${path}${items[1]}`]);
            assert.equal(rows.length, 1);
            assert.equal(rows[0].length, columns.length);
            assert.deepEqual(errors.map((e) => [e.count, e.first]), [[1, [String(items[1])]]]);
            assert.equal(coverage.not_included.length > 0, plan === 'free');
            assert.equal(rows[0].includes(null), plan === 'free', 'a null is what the plan leaves out, never false');
            const validate = ajv.compile(def.tool.outputSchema);
            assert.ok(validate(out.structuredContent), ajv.errorsText(validate.errors));
        }
    });
}

// These two take no `detail`, so one left unnamed is one nobody can tell went unchecked.
test('a list of domains names each that went unanswered, and no answer points to an argument its tool lacks', async () => {
    const lost = Array.from({ length: 30 }, (_, i) => `lost${i}.com`);
    const tools = toolsOver(async (input) => (new URL(input.url).pathname.includes('lost')
        ? json({ error: 'no' }, 400) : json(caseBody('domain-paid-answer'))));
    const { errors } = (await tools.get('lookup_domains').handler({ domains: ['a.com', ...lost] })).structuredContent;
    assert.deepEqual(errors.map((e) => [e.count, e.first]), [[30, lost]]);
    for (const { tool } of tools.values()) {
        const pointsToDetail = JSON.stringify([tool.description, tool.outputSchema]).includes('`detail');
        assert.ok(!pointsToDetail || 'detail' in tool.inputSchema.properties, tool.name);
    }
});

// "AS0" is a network nobody runs, and null says that the plan leaves the network out.
test('a domain on no announced network has an empty one', async () => {
    const paid = caseBody('domain-paid-answer');
    const at = async (hosting) => {
        const def = toolsOver(async () => json({ ...paid, hosting: hosting })).get('lookup_domains');
        const { columns, rows } = (await def.handler({ domains: ['a.com'] })).structuredContent;
        return rows[0][columns.indexOf('network')];
    };
    assert.equal(await at([{ ...paid.hosting[0], asn: { ...paid.hosting[0].asn, asn: 0, name: '' } }]), '');
    assert.equal(await at([]), '');
});

test('the short catalog keeps what tells a family apart and what its license says', async () => {
    const licensed = {
        base: 'vpn_ip', name: 'VPN IP', summary: 'VPN ranges.', standing: 'licensed', open: false,
        license_type: 'standard', starts: '2026-01-01T00:00:00.000Z', expires: '2027-01-01T00:00:00.000Z',
        renews_at: null, notice_due_at: null,
        versions: [{ id: 'vpn_ip_v1', version: 1, summary: 'v1', formats: ['csvgz'], sample_formats: [] }],
    };
    const open = { ...licensed, base: 'tor_ip', name: 'Tor IP', open: true, expires: null,
        versions: [{ ...licensed.versions[0], id: 'tor_ip_v1' }] };
    const def = toolsOver(async () => json({ databases: [licensed, open] })).get('list_databases');
    const out = await def.handler({});
    assert.deepEqual(out.structuredContent.databases, [
        { base: 'vpn_ip', name: 'VPN IP', standing: 'licensed', license_type: 'standard',
            starts: '2026-01-01T00:00:00.000Z', expires: '2027-01-01T00:00:00.000Z', versions: [{ id: 'vpn_ip_v1' }] },
        { base: 'tor_ip', name: 'Tor IP', standing: 'licensed', open: true, license_type: 'standard',
            starts: '2026-01-01T00:00:00.000Z', versions: [{ id: 'tor_ip_v1' }] },
    ]);
    const validate = ajv.compile(def.tool.outputSchema);
    assert.ok(validate(out.structuredContent), ajv.errorsText(validate.errors));
});
