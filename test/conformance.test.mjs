// Asserts the shared conformance corpus, from the MCP server's side of it.
//
// The twelve language SDKs assert that the corpus decodes into the right client
// values. This one asserts what only a wrapper can get wrong: that a plan-gated
// answer reaches a model carrying an explicit statement of what was NOT checked,
// so an absent member is never read as a negative finding; that the kind and
// retryability the SDK worked out still reach the MODEL, instead of being
// flattened into a generic failure it cannot act on; and that the visibility
// rules survive a layer that could so easily cache or reshape a catalog.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { DATABASE_FORMATS, InternetData } from '@internetdata/internetdata';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

import {
    ASN_LOOKUP_GATED_MEMBERS, createTools, DOMAIN_LOOKUP_GATED_MEMBERS, LOOKUP_GATED_MEMBERS,
} from '../dist/index.js';
import {
    ASN_LOOKUP_RESULT_SCHEMA, DOMAIN_LOOKUP_RESULT_SCHEMA, LOOKUP_MARKERS, LOOKUP_RESULT_SCHEMA,
} from '../dist/schema.gen.js';

const data = JSON.parse(readFileSync(new URL('../testdata/testdata.json', import.meta.url), 'utf8'));

function serving(body, status = 200, headers = {}) {
    const state = { calls: 0 };
    const fn = async () => {
        state.calls++;
        return new Response(JSON.stringify(body), {
            status: status, headers: { 'content-type': 'application/json', ...headers },
        });
    };
    return { fetch: fn, state: state };
}

// Answers every lookup with `body`. A batch arrives as one POST per chunk and is
// answered from the addresses in its body, `body` under each of them.
function lookupServing(body) {
    const state = { calls: 0, paths: [] };
    const fn = async (input) => {
        state.calls++;
        const path = new URL(input.url).pathname;
        state.paths.push(path);
        let answer = body;
        if (path === '/batch') {
            const { ips } = JSON.parse(await input.text());
            answer = { results: Object.fromEntries(ips.map((ip) => [ip, { ...body, ip: ip }])), errors: {} };
        }
        return new Response(JSON.stringify(answer), {
            status: 200, headers: { 'content-type': 'application/json' },
        });
    };
    return { fetch: fn, state: state };
}

const CALLS = {
    lookup: { tool: 'lookup_ip', arg: 'ip', gated: LOOKUP_GATED_MEMBERS, schema: LOOKUP_RESULT_SCHEMA },
    lookupAsn: { tool: 'lookup_asn', arg: 'asn', gated: ASN_LOOKUP_GATED_MEMBERS, schema: ASN_LOOKUP_RESULT_SCHEMA },
    lookupDomain: {
        tool: 'lookup_domain', arg: 'domain', gated: DOMAIN_LOOKUP_GATED_MEMBERS, schema: DOMAIN_LOOKUP_RESULT_SCHEMA,
    },
};

// The members no coverage list names: one that marks the answer rather than reports on a dataset, and a
// deprecated one, whose replacement is beside it.
const unlisted = (call) => Object.entries(CALLS[call].schema.properties)
    .filter(([m, node]) => LOOKUP_MARKERS.includes(m) || node.deprecated === true).map(([m]) => m);

const lookupCase = (name) => data.lookup.find((c) => c.name === name);

// Whether an answer carries a member, `location.city` naming one inside `location`.
function carries(body, member) {
    const [outer, inner] = member.split('.');
    return Object.hasOwn(body, outer) && (inner === undefined || Object.hasOwn(body[outer], inner));
}

async function lookedUp(c) {
    const call = CALLS[c.call];
    const out = await toolsFor(lookupServing(c.body).fetch).get(call.tool).handler({ [call.arg]: c.target });
    assert.equal(out.isError, undefined, `${c.name}: ${out.content?.[0]?.text}`);
    return out;
}

test('every lookup fixture reports exactly the members it did not cover', async () => {
    for (const c of data.lookup.filter((x) => x.expect.raises === undefined)) {
        const got = (await lookedUp(c)).structuredContent;

        const expected = CALLS[c.call].gated.filter((m) => !carries(c.body, m));
        assert.deepEqual(got.coverage.not_included, expected, `${c.name}: not_included`);
        assert.deepEqual(got.result, c.body, `${c.name}: result is the served body, verbatim`);
        for (const m of c.expect.absent.filter((x) => !unlisted(c.call).includes(x))) {
            assert.ok(got.coverage.not_included.includes(m), `${c.name}: ${m} is absent but not reported`);
        }
        for (const m of got.coverage.included) {
            assert.ok(carries(c.body, m), `${c.name}: ${m} reported as included but is absent`);
        }
    }
});

// The members a paid plan adds inside an object every plan is served (`location.city`)
// are as absent from a free answer as a whole dataset is, and named by path.
test('a free answer names every gated member as not covered, nested ones by path', async () => {
    const { structuredContent: { coverage } } = await lookedUp(lookupCase('free-answer'));

    assert.deepEqual(coverage.not_included, [...LOOKUP_GATED_MEMBERS]);
    assert.ok(coverage.not_included.includes('location.city'));
    assert.ok(coverage.not_included.includes('is_vpn'));
    assert.ok(coverage.not_included.includes('company') && coverage.not_included.includes('abuse'));
    assert.ok(coverage.included.includes('location') && coverage.included.includes('is_tor'));
    assert.match(coverage.note, /not a negative result/);
    assert.match(coverage.note, /the address was never checked/);
});

test('a paid answer that found nothing reports full coverage, not absence', async () => {
    for (const name of ['paid-full-shape', 'asn-paid-answer', 'domain-paid-answer']) {
        const { structuredContent: { coverage } } = await lookedUp(lookupCase(name));
        assert.deepEqual(coverage.not_included, [], name);
        assert.match(coverage.note, /real negative result/, name);
    }
});

// The API may stop sending a member it deprecated whatever the plan, so a full answer without one is still full:
// told that a higher plan answers it, a model would offer a plan its user already has.
test('a full answer without its deprecated members still reports full coverage', async () => {
    for (const name of ['paid-full-shape', 'asn-paid-answer', 'domain-paid-answer']) {
        const c = lookupCase(name);
        const gone = unlisted(c.call);
        assert.ok(gone.some((m) => m.endsWith('hosted_domains')), `${name}: the spec deprecates a member to leave out`);
        const body = Object.fromEntries(Object.entries(c.body).filter(([m]) => !gone.includes(m)));

        const { structuredContent: { result, coverage } } = await lookedUp({ ...c, body: body });

        assert.deepEqual(result, body, name);
        assert.deepEqual(coverage.not_included, [], name);
        assert.match(coverage.note, /real negative result/, name);
    }
});

test('a free AS or domain answer says which it was', async () => {
    for (const [name, subject] of [['asn-free-answer', 'AS'], ['domain-free-answer', 'domain']]) {
        const { structuredContent: { coverage } } = await lookedUp(lookupCase(name));
        assert.ok(coverage.not_included.length > 0, name);
        assert.match(coverage.note, new RegExp(`the ${subject} was never checked`), name);
    }
});

// cap_reached marks the answer rather than report on a dataset, so no list names it,
// and a full answer carries it false, verbatim.
test("a free-plan key's full answer reports full coverage and keeps cap_reached", async () => {
    for (const name of ['free-key-full-answer', 'paid-full-shape', 'asn-paid-answer', 'domain-paid-answer']) {
        const { structuredContent: { result, coverage } } = await lookedUp(lookupCase(name));

        assert.equal(result.cap_reached, false, name);
        assert.ok(!coverage.included.includes('cap_reached'), name);
        assert.deepEqual(coverage.not_included, [], name);
        assert.match(coverage.note, /real negative result/, name);
    }
});

const raising = data.lookup.filter((c) => c.expect.raises !== undefined);

// What a capped lookup's error says to a model: that the organization's quota is used up,
// never a figure or a plan, since the same words serve a free key's quota and a paid key's
// quota or cap.
function assertCapped(error, raises, where) {
    assert.equal(error.kind, raises.kind, `${where}: kind`);
    assert.match(error.message, /quota is used up, so the API answered with the basics alone/, `${where}: message`);
    assert.match(error.message, /no negative result/, `${where}: message`);
    assert.doesNotMatch(error.message, /\d|plan|trial|Unlimited|overage|cap\b/i, `${where}: no figure or plan`);
}

// A capped answer is the basics past its organization's quota (none is sent since 2026-12-04),
// and reading it as a result would let a model answer from them as if they were whole. So it is
// a tool error, which a client shows as one, carrying the basics as `result`, and no structured
// content to validate.
test('a capped lookup is a tool error that carries the basics', async () => {
    assert.ok(raising.length >= 4, 'the corpus pins a capped address, AS and domain');
    for (const c of raising) {
        const call = CALLS[c.call];
        const out = await toolsFor(lookupServing(c.body).fetch).get(call.tool).handler({ [call.arg]: c.target });

        assert.equal(out.isError, true, `${c.name}: must be a tool error`);
        assert.equal(out.structuredContent, undefined, `${c.name}: an error carries no structured content`);
        const { error, result } = JSON.parse(out.content[0].text);
        assertCapped(error, c.expect.raises, c.name);
        assert.equal(error.retryable, c.expect.raises.retryable, `${c.name}: retryable`);
        assert.deepEqual(result, c.body, `${c.name}: result is the served basics, verbatim`);
    }
});

test('a cached capped answer is a tool error again, without a second request', async () => {
    const c = lookupCase('capped-answer-cache-hit-raises-again');
    const stub = lookupServing(c.body);
    const tool = toolsFor(stub.fetch, { cache: true }).get('lookup_ip');
    for (const call of [1, 2]) {
        const out = await tool.handler({ ip: c.target });
        assert.equal(out.isError, true, `call ${call}`);
        assertCapped(JSON.parse(out.content[0].text).error, c.expect.raises, `call ${call}`);
    }
    assert.equal(stub.state.calls, c.expect.httpRequests);
});

test('the note reaches a client that only renders content', async () => {
    const out = await lookedUp(lookupCase('free-answer'));

    assert.equal(out.content[0].type, 'text');
    assert.ok(out.content[0].text.includes(out.structuredContent.coverage.note));
});

test('a bogon is answered locally and says so', async () => {
    const stub = lookupServing({});
    const tools = toolsFor(stub.fetch);
    for (const c of data.isBogon.filter((x) => x.expect).slice(0, 8)) {
        const out = await tools.get('lookup_ip').handler({ ip: c.ip });
        assert.match(out.structuredContent.coverage.note, /non-routable/, c.ip);
    }
    assert.equal(stub.state.calls, 0, 'a bogon must never reach the network');
});

// The corpus fixes the bogon shape as the API answers one on a paid plan: every flag
// present and false, every detail object present and empty, and every shared object
// with each key empty, so nothing about it can read as uncovered.
test('a bogon is answered in the full documented shape', async () => {
    const out = await toolsFor(lookupServing({}).fetch).get('lookup_ip').handler({ ip: '10.0.0.1' });
    const body = out.structuredContent.result;
    const shape = data.bogonResponse;

    assert.equal(body.is_bogon, true);
    for (const flag of shape.flagsFalse) {
        assert.equal(body[flag], false, `${flag} must be present and false`);
    }
    for (const obj of shape.emptyObjects) {
        assert.deepEqual(body[obj], {}, `${obj} must be present and empty`);
    }
    for (const list of shape.emptyLists) {
        assert.deepEqual(body[list], [], `${list} must be present and empty`);
    }
    for (const obj of ['location', 'asn', 'company', 'abuse', 'whois', 'rwhois']) {
        assert.deepEqual(body[obj], shape[obj], `${obj} must carry every member, empty`);
    }
    assert.deepEqual(body.hosted_domains, shape.hostedDomains);
    assert.deepEqual(body.reverse_ip, shape.hostedDomains, 'reverse_ip is hosted_domains under its new name');
    assert.equal(body.hostname, shape.hostname);
    assert.deepEqual(out.structuredContent.coverage.not_included, [],
        'nothing is uncovered in a locally answered address');
    assert.ok(!('cap_reached' in body), 'a bogon was never served, so it carries no marker');
});

// A server listening on :: logs every IPv4 visitor as ::ffff:a.b.c.d, and a model triaging that
// log passes the form on: it must find each answer under the address it passed.
test('an IPv4-mapped address is the IPv4 address it carries, keyed as passed', async () => {
    const stub = lookupServing({ ...lookupCase('free-answer').body, ip: '8.8.8.8' });
    const tools = toolsFor(stub.fetch);
    for (const c of data.ipv4Mapped) {
        stub.state.paths.length = 0;
        const out = await tools.get('lookup_ip').handler({ ip: c.ip });
        assert.equal(out.structuredContent.result.ip, c.carries, c.ip);
        assert.equal(out.structuredContent.result.is_bogon, c.expect, c.ip);
        assert.deepEqual(stub.state.paths, c.expect ? [] : [`/${c.carries}`], `${c.ip}: what was sent`);
    }

    const ips = data.ipv4Mapped.map((c) => c.ip);
    const out = await tools.get('lookup_ips').handler({ ips: ips, detail: 'full' });
    assert.deepEqual(Object.keys(out.structuredContent.results), ips);
    for (const c of data.ipv4Mapped) {
        assert.equal(out.structuredContent.results[c.ip].ip, c.carries, c.ip);
    }
});

// Each case serves a value no published list holds. Every tool hands it back as served,
// and its schema admits it, but for a list the spec says never gains a value (a plan's
// tier): that value is refused by its `enum` alone. A case's paths are the API answer's,
// which my_entitlement answers under `entitlement` and a lookup under `result`.
const VOCABULARY_TOOLS = {
    lookup: { name: 'lookup_ip', under: ['result'], args: (target) => ({ ip: target }) },
    myEntitlement: { name: 'my_entitlement', under: ['entitlement'] },
    listDatabases: { name: 'list_databases', under: [], args: () => ({ detail: 'full' }) },
    listDownloads: { name: 'list_downloads', under: [] },
};

test('a value the API adds to a list comes back as served, and only a closed list refuses it', async () => {
    const ajv = new Ajv({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const c of data.vocabulary.cases) {
        const { name, under, args = () => ({}) } = VOCABULARY_TOOLS[c.call];
        const def = toolsFor(serving(c.answer).fetch).get(name);
        const out = await def.handler(args(c.target));
        assert.equal(out.isError, undefined, `${c.name}: ${out.content[0].text}`);

        const refused = [];
        for (const [path, want] of Object.entries(c.expect)) {
            const segs = [...under, ...path.split('.')];
            assert.equal(segs.reduce((v, seg) => v[seg], out.structuredContent), want, `${c.name}: ${path}`);
            const schema = segs.reduce((n, seg) => (/^\d+$/.test(seg) ? n.items : n.properties[seg]),
                def.tool.outputSchema);
            if (Array.isArray(schema.enum) && !schema.enum.includes(want)) {
                assert.match(schema.description, /never gains a value/, `${c.name}: ${path} is closed`);
                refused.push(`/${segs.join('/')}`);
            }
        }

        const validate = ajv.compile(def.tool.outputSchema);
        const valid = validate(out.structuredContent);
        assert.equal(valid, refused.length === 0, `${c.name}: ${ajv.errorsText(validate.errors)}`);
        if (!valid) {
            assert.deepEqual(validate.errors.map((e) => [e.keyword, e.instancePath]),
                refused.map((p) => ['enum', p]), `${c.name}: refused for its closed list alone`);
        }
    }
});

test('batch coverage comes from a served answer, never from a bogon', async () => {
    const free = lookupCase('free-answer');
    const out = await toolsFor(lookupServing(free.body).fetch).get('lookup_ips')
        .handler({ ips: ['10.0.0.1', free.target], detail: 'full' });

    assert.deepEqual(out.structuredContent.coverage.not_included, [...LOOKUP_GATED_MEMBERS],
        'the bogon\'s full shape must not be read as full plan coverage');
    assert.equal(Object.keys(out.structuredContent.results).length, 2);
});

// A capped entry is that address's error, and the rest of the batch is answered. It carries no
// basics, whose schema would repeat the result's in the tool's output schema, and the lists describe
// the answers alone.
test('a capped batch entry is that address\'s error, and the batch returns', async () => {
    for (const c of data.batch.filter((x) => x.expect.errorRaises !== undefined)) {
        const full = { ...lookupCase('paid-full-shape').body };
        const stub = lookupServing(full);
        const fetchImpl = async (input) => {
            const res = await stub.fetch(input.clone());
            const answer = await res.json();
            for (const [addr, body] of Object.entries(c.serve)) {
                answer.results[addr] = body;
            }
            return new Response(JSON.stringify(answer), {
                status: 200, headers: { 'content-type': 'application/json' },
            });
        };
        const tool = toolsFor(fetchImpl, { cache: true }).get('lookup_ips');
        const runs = c.name.includes('cache-hit') ? 2 : 1;
        for (let run = 1; run <= runs; run++) {
            const out = await tool.handler({ ips: c.input, detail: 'full' });
            const { results, coverage } = out.structuredContent;
            const where = `${c.name}, run ${run}`;

            assert.equal(out.isError, undefined, where);
            assert.deepEqual(Object.keys(results), c.expect.keys, where);
            for (const [addr, raises] of Object.entries(c.expect.errorRaises)) {
                const { error } = results[addr];
                assert.deepEqual(Object.keys(results[addr]), ['error'], `${where}: ${addr} is an error alone`);
                assert.equal(error.kind, raises.kind, `${where}: ${addr}`);
                assert.match(error.message, /quota is used, so this address was not answered in full/,
                    `${where}: ${addr}`);
            }
            assert.deepEqual(coverage.not_included, [], `${where}: the lists are the full answers'`);
        }
        assert.equal(stub.state.calls, c.expect.httpRequests, c.name);
    }
});

// A paid plan can answer a detail object without some of its members: a VPN's confidence and a place's point,
// with how exact it is, come with every field alone. Which object is populated follows the address, so each
// answer names what its own lack.
const PLACE_POINT = ['place.latitude', 'place.longitude', 'place.coord_precision'];
const PARTIAL_DETAILS = ['vpn.confidence', ...PLACE_POINT];

function without(body, paths) {
    const cut = structuredClone(body);
    for (const path of paths) {
        const [outer, inner] = path.split('.');
        delete cut[outer][inner];
    }
    return cut;
}

test('a detail object served without some of its members names each by path', async () => {
    const full = lookupCase('paid-every-detail');
    const cut = { ...full, body: without(full.body, PARTIAL_DETAILS) };
    const { structuredContent: { coverage } } = await lookedUp(cut);

    assert.deepEqual(coverage.not_included, PARTIAL_DETAILS);
    assert.ok(coverage.included.includes('vpn') && coverage.included.includes('place'));
    assert.match(coverage.note, /not a negative result/);
});

test('an empty detail object names nothing: its flag is false', async () => {
    const full = lookupCase('paid-every-detail');
    const { structuredContent: { coverage } } = await lookedUp({ ...full, body: { ...full.body, vpn: {}, place: {} } });

    assert.deepEqual(coverage.not_included, []);
    assert.match(coverage.note, /real negative result/);
});

// One schema declares the three details, while no datacenter proxy's answer says how it matched.
test('a proxy detail lacks its match by plan for a residential or mobile proxy alone', async () => {
    const full = lookupCase('paid-every-detail');
    assert.ok(full.body.resproxy.match && full.body.mobproxy.match && full.body.dcproxy.provider);
    assert.equal(full.body.dcproxy.match, undefined);
    const whole = await lookedUp(full);
    assert.deepEqual(whole.structuredContent.coverage.not_included, []);

    const cut = await lookedUp({ ...full, body: without(full.body, ['resproxy.match', 'mobproxy.match']) });
    assert.deepEqual(cut.structuredContent.coverage.not_included, ['resproxy.match', 'mobproxy.match']);
});

// An address that is neither a VPN nor a place has nothing cut from it, which is no narrower a plan.
test('a batch joins the detail members its answers lack, whatever each address is', async () => {
    const full = lookupCase('paid-every-detail').body;
    const answers = {
        '192.0.1.1': { ...without(full, ['vpn.confidence']), place: {} },
        '192.0.1.2': { ...without(full, PLACE_POINT), vpn: {} },
        '192.0.1.3': { ...full, vpn: {}, place: {} },
    };
    const coverage = await batchCovered(answers);

    assert.deepEqual(coverage.not_included, PARTIAL_DETAILS);
    assert.match(coverage.note, /^The fields in not_included were not returned/, 'one plan, so no word of a mixed batch');
});

// A client's cache can hold answers from before its key's plan changed.
test('a batch whose answers differ inside a detail object, or by it, says so', async () => {
    const full = lookupCase('paid-every-detail').body;
    const cut = without(full, ['vpn.confidence']);
    const inside = await batchCovered({ '192.0.1.1': cut, '192.0.1.2': full });
    assert.deepEqual(inside.not_included, ['vpn.confidence']);
    assert.match(inside.note, /^The answers in this batch do not all carry the same fields/);

    const whole = await batchCovered({ '192.0.1.1': cut, '192.0.1.2': lookupCase('free-answer').body });
    assert.deepEqual(whole.not_included, [...LOOKUP_GATED_MEMBERS], 'the object named whole, not its member too');
    assert.match(whole.note, /^The answers in this batch do not all carry the same fields/);
});

async function batchCovered(answers) {
    const fetchImpl = async () => new Response(JSON.stringify({ results: answers, errors: {} }), {
        status: 200, headers: { 'content-type': 'application/json' },
    });
    const out = await toolsFor(fetchImpl).get('lookup_ips').handler({ ips: Object.keys(answers) });
    return out.structuredContent.coverage;
}

test('an all-bogon batch declines to claim coverage', async () => {
    const stub = lookupServing({});
    const out = await toolsFor(stub.fetch).get('lookup_ips').handler({ ips: ['10.0.0.1', '192.168.1.1'] });

    assert.match(out.structuredContent.coverage.note, /No served answer/);
    assert.equal(stub.state.calls, 0);
});

function toolsFor(fetchImpl, opts = {}) {
    // Retries off: the corpus pins which failures are RETRYABLE, and asserting
    // that is separate from waiting for the SDK's backoff to run out. The cache
    // off too, so every lookup reaches the stub it is asserted against.
    const client = new InternetData({ apiKey: 'k', retries: 0, cache: false, fetch: fetchImpl, ...opts });
    return new Map(createTools({ client: client }).map((d) => [d.tool.name, d]));
}

// The error a model sees is the only thing it can act on, so every kind the
// corpus pins has to survive the trip out through a tool result. Getting this
// wrong is silent: the call still fails, just uninformatively.
test('every corpus error reaches the model with its kind and retryability', async () => {
    for (const c of data.errors) {
        const stub = serving(c.body, c.status, c.headers ?? {});
        const out = await toolsFor(stub.fetch).get('list_databases').handler({ detail: 'full' });

        assert.equal(out.isError, true, `${c.name}: must be a tool error`);
        assert.equal(out.structuredContent, undefined,
            `${c.name}: an error must not be validated against the outputSchema`);

        const { error } = JSON.parse(out.content[0].text);
        assert.equal(error.kind, c.expect.kind, `${c.name}: kind`);
        assert.equal(error.retryable, c.expect.retryable, `${c.name}: retryable`);
        if (c.expect.message !== undefined) {
            assert.equal(error.message, c.expect.message, `${c.name}: message`);
        }
    }
});

// The pair the corpus exists to separate. Both are HTTP 429 and only the header
// tells them apart, so a wrapper that reported one flag for both would turn a
// spent quota into a retry loop.
test('the two 429s stay distinguishable at the tool boundary', async () => {
    const transient = data.errors.find((c) => c.name === 'rate-limited-transient');
    const spent = data.errors.find((c) => c.name === 'quota-spent');

    const a = await toolsFor(serving(transient.body, 429, transient.headers).fetch)
        .get('list_databases').handler({ detail: 'full' });
    const b = await toolsFor(serving(spent.body, 429).fetch)
        .get('list_databases').handler({ detail: 'full' });

    assert.equal(JSON.parse(a.content[0].text).error.retryable, true);
    assert.equal(JSON.parse(b.content[0].text).error.retryable, false);
});

// `unknown-dataset` is a 404. Three of the first four vpndetection SDKs let a
// 4xx outside the enumerated list fall through to a retryable server_error, so
// a misspelled ID was retried twice before failing.
test('a 4xx outside the enumerated ones is not retryable', async () => {
    const c = data.errors.find((x) => x.name === 'unknown-dataset');
    const out = await toolsFor(serving(c.body, c.status).fetch)
        .get('database_metadata').handler({ dataset_id: 'nope' });
    const { error } = JSON.parse(out.content[0].text);
    assert.equal(error.retryable, false, 'a bad ID must not be retried');
});

test('the published formats are the vocabulary the tools accept', async () => {
    assert.deepEqual([...DATABASE_FORMATS].sort(), [...data.formats].sort());

    const def = toolsFor(serving({}).fetch).get('database_checksum');
    assert.deepEqual([...def.tool.inputSchema.properties.format.enum].sort(),
        [...data.formats].sort());

    const out = await def.handler({ dataset_id: 'bogon_ip_v1', format: 'parquet' });
    assert.equal(out.isError, true, 'a format outside the vocabulary must be refused');
    const { error } = JSON.parse(out.content[0].text);
    assert.equal(error.kind, 'invalid_argument',
        'a format the corpus does not publish is the caller\'s error, not ours');
});

// visibility.clientRules, one test each. The corpus does not name the private
// families - it lands in public repos - so each rule is asserted as behavior.
test('listing-is-returned-as-served: nothing is filtered, reordered or invented', async () => {
    const served = {
        databases: data.standings.map((standing, i) => ({
            base: `fam_${i}`,
            name: `Family ${i}`,
            summary: 'x',
            standing: standing,
            open: false,
            license_type: standing === 'licensed' ? data.license_type[0] : null,
            starts: null,
            expires: null,
            renews_at: null,
            notice_due_at: null,
            versions: [{ id: `fam_${i}_v1`, version: 1, summary: 'v1', formats: [...data.formats] }],
        })),
    };
    const out = await toolsFor(serving(served).fetch).get('list_databases').handler({ detail: 'full' });
    assert.deepEqual(out.structuredContent, served);
});

// A family this organization does not license is ABSENT, not listed as
// unlicensed, so an empty catalog is a real answer. A wrapper that padded it
// from any other source would be publishing a catalog that is not this key's.
test('no-catalog-is-compiled-into-the-client: an empty listing stays empty', async () => {
    const out = await toolsFor(serving({ databases: [] }).fetch).get('list_databases').handler({});
    assert.deepEqual(out.structuredContent, { databases: [] });
});

// The catalog is per key and per moment. A memo anywhere in this layer would
// serve one organization's entitlement to another the moment the hosted
// transport reused a client, which is the exact failure the rule names.
test('a-listing-is-never-reused-across-clients: each call asks again', async () => {
    const first = serving({ databases: [] });
    const tools = toolsFor(first.fetch);
    await tools.get('list_databases').handler({});
    await tools.get('list_databases').handler({});
    assert.equal(first.state.calls, 2, 'a second call must reach the API, not a memo');

    const second = serving({
        databases: [{
            base: 'other', name: 'Other', summary: 'x', standing: 'licensed', open: false,
            license_type: 'standard', starts: null, expires: null, renews_at: null,
            notice_due_at: null,
            versions: [{ id: 'other_v1', version: 1, summary: 'v1', formats: ['csvgz'] }],
        }],
    });
    const out = await toolsFor(second.fetch).get('list_databases').handler({ detail: 'full' });
    assert.equal(out.structuredContent.databases.length, 1,
        'a second client must not see the first one\'s answer');
});
