// Emits src/schema.gen.ts from the pinned OpenAPI spec.
//
// Two things come out of it, and both exist so that no copy of a plan table is
// ever written down here. The MEMBER lists are what a coverage note is derived
// from: an answer's absent members are the spec's members minus the ones served,
// so a field added to the API appears in the note as soon as the spec is
// refreshed. The output SCHEMAS are what MCP clients validate a tool result
// against, so a tool's advertised shape and the shape the API serves are one claim.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(resolve(root, 'spec/openapi.json'), 'utf8'));

const schema = (name) => {
    const node = spec.components.schemas[name];
    if (node === undefined) {
        throw new Error(`spec has no components.schemas.${name}`);
    }
    return openVocabularies(toJsonSchema(spec, node));
};

// How the spec says a list in an answer is closed, in its own words.
const CLOSED_LIST = /\bnever gains a value\b/;

const lookup = schema('LookupResponse');
const asnLookup = schema('AsnLookupResponse');
const domainLookup = schema('DomainLookupResponse');

// Members that mark an answer rather than report on a dataset. `cap_reached` says
// whether an answer to a key has every field, so it is neither something a plan
// covers nor something whose absence means anything: it stays out of every coverage
// list. Checked against the spec, so a rename there fails this script rather than
// quietly turning a marker into a dataset.
const markers = ['cap_reached'];
const ip = coverageMembers('LookupResponse', lookup, '/{ip}');
const asn = coverageMembers('AsnLookupResponse', asnLookup, '/asn/{asn}');
const domain = coverageMembers('DomainLookupResponse', domainLookup, '/domain/{domain}');

// Members of a shared detail schema that one of its objects never has, on any plan. How an address
// matched is said of a residential or mobile proxy alone. Declared under `dcproxy` too, it would be
// named as what the plan left out of every datacenter proxy's answer. Checked against the spec, as
// the markers are.
const neverServed = { dcproxy: ['match'] };
for (const [outer, inner] of Object.entries(neverServed)) {
    for (const m of inner) {
        if (!(m in lookup.properties[outer].properties)) {
            throw new Error(`the spec declares no ${outer}.${m}: update the neverServed list`);
        }
        delete lookup.properties[outer].properties[m];
    }
}

// The one list the spec closes. Reworded there, it would open here with every check still green.
const entitlement = schema('Entitlement');
if (!Array.isArray(entitlement.properties.plan.properties.tier.enum)) {
    throw new Error('the spec closes no plan.tier in the words CLOSED_LIST reads: update it');
}

const downloadsLimit = queryParam('/api/v2/database/downloads', 'limit');

// What a delivery is asked for and answers. `rc` is an answer's own success marker, which a tool's says by
// being no error.
const deliveryRequest = toJsonSchema(spec, spec.components.schemas.DeliveryCreateRequest).properties;
const deliveryChange = toJsonSchema(spec, spec.components.schemas.DeliveryUpdateRequest).properties;
const deliveryResult = schema('DeliveryDestinationResult').properties;
const historyPage = queryParam('/api/v1/iam/delivery/history', 'page_size');

// Usage, usage alerts, narrower API keys and plans.
const usageSeriesBy = queryParam('/api/v1/iam/usage', 'by');
const usageTopBy = queryParam('/api/v1/iam/usage/top', 'by');
const usageSince = queryParam('/api/v1/iam/usage', 'since');
const usageUntil = queryParam('/api/v1/iam/usage', 'until');
const alertCreate = toJsonSchema(spec, spec.components.schemas.UsageAlertCreateRequest).properties;
const alertUpdate = toJsonSchema(spec, spec.components.schemas.UsageAlertUpdateRequest).properties;
const apikeyCreate = toJsonSchema(spec, spec.components.schemas.AccountCreateApikeyRequest).properties;

const out = `${banner()}

export const LOOKUP_MEMBERS: readonly string[] = ${list(ip.all)};

export const LOOKUP_GATED_MEMBERS: readonly string[] = ${list(ip.gated)};

export const LOOKUP_DETAIL_MEMBERS: Readonly<Record<string, readonly string[]>> = ${ts(detailMembers(lookup, ip.all))};

export const ASN_LOOKUP_MEMBERS: readonly string[] = ${list(asn.all)};

export const ASN_LOOKUP_GATED_MEMBERS: readonly string[] = ${list(asn.gated)};

export const DOMAIN_LOOKUP_MEMBERS: readonly string[] = ${list(domain.all)};

export const DOMAIN_LOOKUP_GATED_MEMBERS: readonly string[] = ${list(domain.gated)};

export const LOOKUP_MARKERS: readonly string[] = ${list(markers)};

export const SPEC_VERSION = '${spec.info.version}';

/** The most history rows \`list_downloads\` may ask for. The API clamps to the same. */
export const DOWNLOADS_LIMIT = ${numeric(downloadsLimit, 'maximum')};

/** The fewest it may ask for. */
export const DOWNLOADS_LIMIT_MIN = ${numeric(downloadsLimit, 'minimum')};

/** What the API returns when \`list_downloads\` names no limit. */
export const DOWNLOADS_LIMIT_DEFAULT = ${numeric(downloadsLimit, 'default')};

// Matches the shape the MCP Tool type wants for inputSchema/outputSchema, so a
// generated schema can be handed straight to a tool definition.
export interface ObjectSchema {
    type: 'object';
    properties?: Record<string, object>;
    required?: string[];
    [k: string]: unknown;
}

export const LOOKUP_RESULT_SCHEMA: ObjectSchema = ${ts(lookup)};

export const ASN_LOOKUP_RESULT_SCHEMA: ObjectSchema = ${ts(asnLookup)};

export const DOMAIN_LOOKUP_RESULT_SCHEMA: ObjectSchema = ${ts(domainLookup)};

export const DATABASE_SCHEMA: ObjectSchema = ${ts(schema('Database'))};

export const DATABASE_METADATA_SCHEMA: ObjectSchema = ${ts(schema('DatabaseMetadata'))};

export const DB_CHECKSUMS_SCHEMA: ObjectSchema = ${ts(schema('DbChecksums'))};

export const DOWNLOAD_SCHEMA: ObjectSchema = ${ts(schema('Download'))};

export const ENTITLEMENT_SCHEMA: ObjectSchema = ${ts(entitlement)};

export const DELIVERY_KINDS = ${tuple(deliveryRequest.kind.enum)};

export const DELIVERY_MODES = ${tuple(deliveryRequest.mode.enum)};

export const DELIVERY_NAME_MAX = ${bound(deliveryRequest, 'name', 'maxLength')};

export const DELIVERY_RETENTION_MIN = ${bound(deliveryRequest, 'retention_days', 'minimum')};

export const DELIVERY_RETENTION_MAX = ${bound(deliveryRequest, 'retention_days', 'maximum')};

/** What the API says of each field a destination is saved with. */
export const DELIVERY_FIELDS = ${ts(descriptions({ ...deliveryRequest, ...deliveryChange }))} as const;

/** The most attempts, or webhook events, one page of a delivery's history holds. */
export const DELIVERY_PAGE_MAX = ${numeric(historyPage, 'maximum')};

export const DELIVERY_PAGE_DEFAULT = ${numeric(historyPage, 'default')};

export const DELIVERY_DESTINATION_SCHEMA: ObjectSchema = ${ts(schema('DeliveryDestination'))};

export const DELIVERY_LIMITS_SCHEMA: ObjectSchema = ${ts(schema('DeliveryDestinationList').properties.limits)};

export const DELIVERY_SETUP_SCHEMA: ObjectSchema = ${ts(deliveryResult.setup)};

export const DELIVERY_TEST_SCHEMA: ObjectSchema = ${ts(withoutRc('DeliveryTestResult'))};

export const DELIVERY_NOW_SCHEMA: ObjectSchema = ${ts(withoutRc('DeliveryNowResult'))};

export const DELIVERY_HISTORY_SCHEMA: ObjectSchema = ${ts(withoutRc('DeliveryHistory'))};

export const DELIVERY_EVENTS_SCHEMA: ObjectSchema = ${ts(withoutRc('DeliveryWebhookAttempts'))};

export const USAGE_SERIES_BY = ${tuple(usageSeriesBy.schema.enum)};

export const USAGE_TOP_BY = ${tuple(usageTopBy.schema.enum)};

export const USAGE_QUERY_FIELDS = ${ts({
        since: usageSince.description,
        until: usageUntil.description,
        series_by: usageSeriesBy.description,
        top_by: usageTopBy.description,
    })} as const;

export const USAGE_SCHEMA: ObjectSchema = ${ts(withoutRc('Usage'))};

export const USAGE_RANKING_SCHEMA: ObjectSchema = ${ts(withoutRc('UsageRanking'))};

export const USAGE_ALERT_NAME_MAX = ${bound(alertCreate, 'name', 'maxLength')};

export const USAGE_ALERT_PCT_MIN = ${bound(alertCreate, 'threshold_pct', 'minimum')};

export const USAGE_ALERT_PCT_MAX = ${bound(alertCreate, 'threshold_pct', 'maximum')};

export const USAGE_ALERT_FIELDS = ${ts(descriptions({ ...alertCreate, ...alertUpdate }))} as const;

export const USAGE_ALERT_SCHEMA: ObjectSchema = ${ts(schema('UsageAlert'))};

export const USAGE_ALERT_LIST_SCHEMA: ObjectSchema = ${ts(withoutRc('UsageAlertList'))};

export const API_KEY_FIELDS = ${ts(descriptions(apikeyCreate))} as const;

export const CREATED_API_KEY_SCHEMA: ObjectSchema = ${ts(withoutRc('AccountCreatedApikey'))};

export const BILLING_PLANS_SCHEMA: ObjectSchema = ${ts(withoutRc('BillingPlans'))};
`;

writeFileSync(resolve(root, 'src/schema.gen.ts'), out);
console.log(`src/schema.gen.ts  (spec ${spec.info.version}, ${ip.all.length} address, `
    + `${asn.all.length} AS and ${domain.all.length} domain lookup members)`);

// What a coverage note reads off one kind of answer: every member it may carry, and
// the ones a plan may leave out. A member the spec does not require is a plan's.
// A required one can still hold members only a paid plan is served (`location.city`,
// `asn.type`): its schema's own `required` list is what every plan gets, so the
// rest are named by path. A detail object requires nothing, since `{}` is its answer
// under a false flag, so none of its members is named here: see detailMembers.
// A member named for its lookup's own query parameter (`user_agent`) answers that
// parameter, not the plan, and is absent when none was sent: it stays out, as a marker does.
// So does a deprecated member, which the API may stop sending on every plan: its replacement
// is listed beside it.
function coverageMembers(name, answer, path) {
    for (const m of markers) {
        if (!(m in answer.properties)) {
            throw new Error(`${m} is no longer a ${name} member: update the markers list`);
        }
    }
    const operation = spec.paths[path]?.get;
    if (operation === undefined) {
        throw new Error(`spec has no GET ${path}, which answers ${name}`);
    }
    const params = (operation.parameters ?? []).filter((q) => q.in === 'query');
    const skipped = [...markers, ...params.map((q) => q.name)];
    const required = answer.required ?? [];
    const top = Object.keys(answer.properties)
        .filter((m) => !skipped.includes(m) && answer.properties[m].deprecated !== true);
    const nested = required.flatMap((m) => {
        const member = answer.properties[m];
        if (member.type !== 'object' || member.properties === undefined || member.required === undefined) {
            return [];
        }
        return Object.keys(member.properties)
            .filter((p) => !member.required.includes(p))
            .map((p) => `${m}.${p}`);
    });
    return {
        all: [...top, ...nested],
        gated: [...top.filter((m) => !required.includes(m)), ...nested],
    };
}

// The members of each object of an answer that coverageMembers names none of by path, so that
// one a plan leaves out of a populated object is told from the object it was served in: a VPN's
// confidence comes with every field alone, and its schema cannot say so, since `{}` answers a
// false flag. Only an address's: every member of its objects is there or the plan's, while a
// domain's `ip_ranges.domains` is absent where it has no ranges, on any plan. A deprecated
// member's absence says nothing a caller should act on.
function detailMembers(answer, named) {
    const objects = Object.entries(answer.properties).filter(([m, node]) => named.includes(m)
        && !named.some((n) => n.startsWith(`${m}.`))
        && node.deprecated !== true && node.type === 'object' && node.properties !== undefined);
    return Object.fromEntries(objects.map(([m, node]) => [m,
        Object.keys(node.properties).filter((p) => node.properties[p].deprecated !== true)]));
}

// The bounds the API enforces on one query parameter, read off the spec rather
// than restated in the manifest. Each reaches a tool description and its runtime
// check by re-pinning the spec, the same contract the output schemas have. The
// DEFAULT is the copy that misleads soonest: it is stated in prose a model
// reads, and nothing rejects it once the API moves off it.
function queryParam(path, name) {
    const params = (spec.paths[path]?.get?.parameters ?? []).map((q) => toJsonSchema(spec, q));
    const param = params.find((q) => q.name === name && q.in === 'query');
    if (param?.schema === undefined) {
        throw new Error(`spec has no query parameter ?${name} on GET ${path}`);
    }
    return { path: path, name: name, schema: param.schema, description: (param.description ?? '').trim() };
}

function numeric(param, field) {
    const value = param.schema[field];
    if (typeof value !== 'number') {
        throw new Error(`spec has no numeric ${field} for GET ${param.path} ?${param.name}`);
    }
    return value;
}

// Rewrites a spec schema into the JSON Schema an MCP client validates tool
// output with, which is not the dialect the spec is written in.
//
// Every $ref is inlined: that validator has no document to resolve a local $ref
// against, so a schema carrying one would fail validation rather than skip it.
//
// OpenAPI 3.0's `nullable: true` becomes a `null` member of `type`. JSON Schema
// has no `nullable` keyword, so a validator that follows it ignores the keyword
// and rejects every null the API serves - the Python MCP SDK's does. Ajv, which
// the TS SDK and this repo's tests use, honors `nullable` as an OpenAPI
// extension, so no TS client can see the difference.
function toJsonSchema(doc, node, seen = new Set()) {
    if (node === null || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map((n) => toJsonSchema(doc, n, seen));
    }
    if (typeof node.$ref === 'string') {
        if (seen.has(node.$ref)) {
            throw new Error(`circular $ref: ${node.$ref}`);
        }
        const path = node.$ref.replace(/^#\//, '').split('/');
        let target = doc;
        for (const p of path) {
            target = target[p];
        }
        if (target === undefined) {
            throw new Error(`unresolvable $ref: ${node.$ref}`);
        }
        return toJsonSchema(doc, target, new Set([...seen, node.$ref]));
    }
    const out = {};
    for (const [k, v] of Object.entries(node)) {
        if (k === 'example' || k === 'examples') {
            continue;
        }
        if (k === 'nullable' && typeof v === 'boolean') {
            continue;
        }
        out[k] = toJsonSchema(doc, v, seen);
    }
    if (node.nullable === true) {
        // Only `type` widens. OpenAPI 3.0.3 leaves every other constraint as
        // written, so an enum admits null only where it lists null itself.
        if (typeof node.type !== 'string') {
            throw new Error(`nullable with no single type to widen: ${JSON.stringify(node)}`);
        }
        out.type = [node.type, 'null'];
    }
    return flattenSingleAllOf(out);
}

// The spec wraps each detail member as `allOf: [$ref]` purely to hang a
// per-member description off a shared schema. Once the $ref is inlined the
// wrapper is noise, and it hides the member's `type` one level down - which is
// how a reader ends up thinking the member has no type at all. The member's own
// description wins, since it is the more specific one.
function flattenSingleAllOf(node) {
    if (!Array.isArray(node.allOf) || node.allOf.length !== 1) {
        return node;
    }
    const { allOf, ...rest } = node;
    return { ...allOf[0], ...rest };
}

// A list in an answer is the API's to extend, and an `enum` makes every validating
// client refuse the whole answer once it does. So a list stays an `enum` only where the
// spec says it never gains a value (a plan's tier); every other one names today's values
// in its description. Runs after the translation, to read a flattened member's own.
function openVocabularies(node) {
    if (node === null || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(openVocabularies);
    }
    const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, openVocabularies(v)]));
    if (!Array.isArray(node.enum) || CLOSED_LIST.test(node.description ?? '')) {
        return out;
    }
    if (node.type === undefined) {
        throw new Error(`an enum with no type to keep once it opens: ${JSON.stringify(node)}`);
    }
    const { enum: values, ...open } = out;
    const known = values.filter((v) => v !== null).map((v) => `\`${v}\``).join(', ');
    const said = `Known values: ${known}; the API may add more.`;
    return {
        ...open,
        description: open.description === undefined ? said : `${open.description.trimEnd()} ${said}`,
    };
}

function withoutRc(name) {
    const { rc, ...properties } = schema(name).properties;
    if (rc === undefined) {
        throw new Error(`${name} has no rc to leave out`);
    }
    return { ...schema(name), properties: properties, required: schema(name).required.filter((m) => m !== 'rc') };
}

function bound(properties, name, field) {
    const value = properties[name]?.[field];
    if (typeof value !== 'number') {
        throw new Error(`the spec states no ${field} for a delivery's ${name}`);
    }
    return value;
}

function descriptions(properties) {
    return Object.fromEntries(Object.entries(properties).map(([name, node]) => [name, node.description.trim()]));
}

function tuple(values) {
    return `[${values.map((v) => `'${v}'`).join(', ')}] as const`;
}

function list(names) {
    return `[\n${names.map((m) => `    '${m}',`).join('\n')}\n]`;
}

function ts(node) {
    return JSON.stringify(node, null, 4);
}

function banner() {
    return '// Code generated by scripts/gen-schema.mjs from spec/openapi.json. DO NOT EDIT.';
}
