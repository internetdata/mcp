import { z } from 'zod';

import type { InternetData } from '@internetdata/internetdata';
import type { CallToolResult, Tool } from '@modelcontextprotocol/server';

import type { ToolDef } from './tools.js';

import { asDeclared, ASK_FIRST, explainAccount, jsonSchema, objectSchema, ok, WELL_FORMED } from './results.js';
import {
    API_KEY_FIELDS, BILLING_PLANS_SCHEMA, CREATED_API_KEY_SCHEMA, USAGE_ALERT_FIELDS, USAGE_ALERT_LIST_SCHEMA,
    USAGE_ALERT_NAME_MAX, USAGE_ALERT_PCT_MAX, USAGE_ALERT_PCT_MIN, USAGE_ALERT_SCHEMA, USAGE_QUERY_FIELDS,
    USAGE_RANKING_SCHEMA, USAGE_SCHEMA, USAGE_SERIES_BY, USAGE_TOP_BY,
} from './schema.gen.js';

// Usage, usage alerts, narrower API keys and plans, all by API key. Offered beside database deliveries where
// the caller holds the key itself.

const NO_INPUT = z.strictObject({});
const RFC3339 = z.iso.datetime({ offset: true });
const ALERT_ID = z.guid().describe('The alert\'s `id`, from `list_usage_alerts`.');
const NON_BLANK = WELL_FORMED.min(1).refine((text) => text.trim().length > 0, 'must not be blank');

const USAGE_POINTS_BUDGET = 400;
const USAGE_SERIES_SHOWN = 10;
const USAGE_POINTS_PER_SERIES = 40;

const USAGE_TRUNCATED_SCHEMA = {
    type: 'object',
    description: 'Present only when the series or points were cut short to stay within a readable response size.',
    properties: {
        series_shown: { type: 'integer' },
        series_total: { type: 'integer' },
        points_shown: { type: 'integer' },
        points_total: { type: 'integer' },
        note: { type: 'string' },
    },
    required: ['series_shown', 'series_total', 'points_shown', 'points_total', 'note'],
} as const;

const SERIES_INPUT = z.strictObject({
    since: RFC3339.optional().describe(USAGE_QUERY_FIELDS.since),
    until: RFC3339.optional().describe(USAGE_QUERY_FIELDS.until),
    by: z.enum(USAGE_SERIES_BY).optional().describe(USAGE_QUERY_FIELDS.series_by),
    detail: z.enum(['short', 'full']).default('short').describe(
        `\`short\` caps large multi-series responses over ${USAGE_POINTS_BUDGET} points to the top `
        + `${USAGE_SERIES_SHOWN} series by total and the last ${USAGE_POINTS_PER_SERIES} points of each. `
        + '`full` returns every series and point.'),
});

const TOP_INPUT = z.strictObject({
    by: z.enum(USAGE_TOP_BY).describe(USAGE_QUERY_FIELDS.top_by),
    since: RFC3339.optional().describe(USAGE_QUERY_FIELDS.since),
    until: RFC3339.optional().describe(USAGE_QUERY_FIELDS.until),
});

const SAVE_ALERT_INPUT = z.strictObject({
    id: ALERT_ID.optional().describe('The alert to change. Leave it out to add one.'),
    name: WELL_FORMED.max(USAGE_ALERT_NAME_MAX).optional().describe(USAGE_ALERT_FIELDS.name),
    threshold_pct: z.number().int().min(USAGE_ALERT_PCT_MIN).max(USAGE_ALERT_PCT_MAX).optional()
        .describe(`${USAGE_ALERT_FIELDS.threshold_pct} Needed to add one.`),
}).superRefine(({ id, name, threshold_pct }, ctx) => {
    const refuse = (path: string, message: string): void => {
        ctx.addIssue({ code: 'custom', path: [path], message: message });
    };
    if (id === undefined && threshold_pct === undefined) {
        refuse('threshold_pct', 'a new alert needs threshold_pct; to change one, pass its id');
    }
    if (id !== undefined && name === undefined && threshold_pct === undefined) {
        refuse('id', 'pass name or threshold_pct to change beside it');
    }
});

const DELETE_ALERT_INPUT = z.strictObject({ id: ALERT_ID });

const CREATE_KEY_INPUT = z.strictObject({
    name: NON_BLANK.max(100).describe(API_KEY_FIELDS.name),
    allowed_scopes: z.array(NON_BLANK).min(1).describe(API_KEY_FIELDS.allowed_scopes),
    allowed_cidrs: z.array(NON_BLANK).max(100).optional().describe(API_KEY_FIELDS.allowed_cidrs),
    expires: RFC3339.nullable().optional().describe(API_KEY_FIELDS.expires),
});

const KEYS_URL = 'https://app.internetdata.io/api/keys';

export interface AccountGroupOptions {
    usage?: boolean;
    apiKeys?: boolean;
    plans?: boolean;
}

type AccountGroup = keyof AccountGroupOptions;

export function accountTools(client: InternetData, opts: AccountGroupOptions = {}): ToolDef[] {
    const enabled: Record<AccountGroup, boolean> = {
        usage: opts.usage !== false,
        apiKeys: opts.apiKeys !== false,
        plans: opts.plans !== false,
    };
    if (!enabled.usage && !enabled.apiKeys && !enabled.plans) {
        return [];
    }
    const { usage, apiKeys, billing } = client;
    const defs: {
        group: AccountGroup; def: ToolDef; refusals: Readonly<Record<string, string>>; made?: string;
    }[] = [
        {
            group: 'usage',
            def: {
                tool: {
                    name: 'usage_series',
                    title: 'Usage over time',
                    description: 'How many requests the organization made in each hour (for a period up to 14 days) '
                        + 'or day (longer), defaulting to the last 30 days. Without `by`, returns the exact counts '
                        + 'used for the quota and invoices (`exact: true` within the last 90 days). With `by` '
                        + '(`status` or `key`), returns counts from the request log, refused requests included. '
                        + `Answers over ${USAGE_POINTS_BUDGET} points are trimmed to the top ${USAGE_SERIES_SHOWN} `
                        + `series by total and the last ${USAGE_POINTS_PER_SERIES} points of each, with `
                        + '`truncated` ahead of the series, unless `detail: "full"` is passed. '
                        + 'Needs a key with the "See usage" permission (`usage.read`).',
                    inputSchema: jsonSchema(SERIES_INPUT),
                    outputSchema: objectSchema({
                        truncated: USAGE_TRUNCATED_SCHEMA,
                        ...USAGE_SCHEMA.properties,
                    }, USAGE_SCHEMA.required ?? []),
                    annotations: {
                        readOnlyHint: true,
                        destructiveHint: false,
                        idempotentHint: false,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    const { since, until, by, detail } = SERIES_INPUT.parse(args);
                    const result = await usage.series({ since: since, until: until, by: by });
                    const body = asDeclared(result, USAGE_SCHEMA) as Record<string, unknown>;
                    return ok(detail === 'full' ? body : boundUsageSeries(body));
                },
            },
            refusals: USAGE_REFUSALS,
        },
        {
            group: 'usage',
            def: {
                tool: {
                    name: 'usage_top',
                    title: 'Top usage values',
                    description: 'The most frequent values of one property of the organization\'s requests or '
                        + 'lookups, descending by count, defaulting to the last 30 days. `status` and `key` count '
                        + 'requests; `client_ip` and `user_agent` return the 50 busiest with a null `total`; '
                        + '`dataset`, `country`, `asn`, `company_type` and `kind` count lookups classified once a '
                        + 'UTC day, through `through`. Needs a key with the "See usage" permission (`usage.read`).',
                    inputSchema: jsonSchema(TOP_INPUT),
                    outputSchema: USAGE_RANKING_SCHEMA as Tool['outputSchema'],
                    annotations: {
                        readOnlyHint: true,
                        destructiveHint: false,
                        idempotentHint: false,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    const { by, since, until } = TOP_INPUT.parse(args);
                    const result = await usage.top({ by: by, since: since, until: until });
                    return ok(asDeclared(result, USAGE_RANKING_SCHEMA) as Record<string, unknown>);
                },
            },
            refusals: USAGE_REFUSALS,
        },
        {
            group: 'usage',
            def: {
                tool: {
                    name: 'list_usage_alerts',
                    title: 'List usage alerts',
                    description: 'This organization\'s quota usage alerts and the maximum number it may have '
                        + '(`max`). An alert emails organization members when usage since `window_start` reaches '
                        + '`threshold_pct` percent of the quota. Needs a key with "See usage" (`usage.read`) or '
                        + '"Manage usage alerts" (`alerts.manage`).',
                    inputSchema: jsonSchema(NO_INPUT),
                    outputSchema: USAGE_ALERT_LIST_SCHEMA as Tool['outputSchema'],
                    annotations: {
                        readOnlyHint: true,
                        destructiveHint: false,
                        idempotentHint: true,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    NO_INPUT.parse(args);
                    const result = await usage.listAlerts();
                    return ok(asDeclared(result, USAGE_ALERT_LIST_SCHEMA) as Record<string, unknown>);
                },
            },
            refusals: LIST_ALERT_REFUSALS,
        },
        {
            group: 'usage',
            def: {
                tool: {
                    name: 'save_usage_alert',
                    title: 'Add or change a usage alert',
                    description: 'Add a quota usage alert (without `id`) or update one (with `id`, omitted fields '
                        + `stay, empty \`name\` clears the name). ${ASK_FIRST} An alert emails organization members `
                        + 'when usage reaches `threshold_pct` percent of the quota; values above 100 apply to plans '
                        + 'with overage. Needs a key with "Manage usage alerts" (`alerts.manage`).',
                    inputSchema: jsonSchema(SAVE_ALERT_INPUT),
                    outputSchema: objectSchema({ alert: USAGE_ALERT_SCHEMA }, ['alert']),
                    annotations: {
                        readOnlyHint: false,
                        destructiveHint: false,
                        idempotentHint: false,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    const { id, name, threshold_pct } = SAVE_ALERT_INPUT.parse(args);
                    const saved = id === undefined
                        ? await usage.createAlert({ name: name, thresholdPct: threshold_pct! })
                        : await usage.updateAlert(id, { name: name, thresholdPct: threshold_pct });
                    return ok({ alert: asDeclared(saved, USAGE_ALERT_SCHEMA) });
                },
            },
            refusals: ALERT_REFUSALS,
            made: 'read `list_usage_alerts`',
        },
        {
            group: 'usage',
            def: {
                tool: {
                    name: 'delete_usage_alert',
                    title: 'Delete a usage alert',
                    description: 'Delete a quota usage alert so it no longer emails organization members. A deleted '
                        + `default alert is not recreated. ${ASK_FIRST} Needs a key with "Manage usage alerts" `
                        + '(`alerts.manage`).',
                    inputSchema: jsonSchema(DELETE_ALERT_INPUT),
                    outputSchema: objectSchema({
                        deleted: { type: 'string', description: 'The ID of the alert that is gone.' },
                    }, ['deleted']),
                    annotations: {
                        readOnlyHint: false,
                        destructiveHint: true,
                        idempotentHint: true,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    const { id } = DELETE_ALERT_INPUT.parse(args);
                    await usage.deleteAlert(id);
                    return ok({ deleted: id });
                },
            },
            refusals: ALERT_REFUSALS,
            made: 'read `list_usage_alerts`',
        },
        {
            group: 'apiKeys',
            def: {
                tool: {
                    name: 'create_api_key',
                    title: 'Create a narrower API key',
                    description: 'Create an API key no wider than the key this server is running on: `allowed_scopes` '
                        + 'must be scopes the calling key holds (account permissions such as `delivery.manage`, '
                        + '`usage.read`, `alerts.manage` and `apikeys.create` cannot be passed on), `allowed_cidrs` '
                        + `within its allowlist, and \`expires\` no later than its own. ${ASK_FIRST} Members who `
                        + 'manage API keys receive an email, revoking the calling key does not revoke keys it '
                        + 'created, and a new key takes about 30 seconds to be accepted. The new key\'s secret '
                        + '(`key`) is returned once and stays in this conversation, so say that before calling. '
                        + 'Needs a key with "Make narrower keys" (`apikeys.create`).',
                    inputSchema: jsonSchema(CREATE_KEY_INPUT),
                    outputSchema: CREATED_API_KEY_SCHEMA as Tool['outputSchema'],
                    annotations: {
                        readOnlyHint: false,
                        destructiveHint: false,
                        idempotentHint: false,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    const { name, allowed_scopes, allowed_cidrs, expires } = CREATE_KEY_INPUT.parse(args);
                    const created = await apiKeys.create({
                        name: name,
                        allowedScopes: allowed_scopes,
                        allowedCidrs: allowed_cidrs,
                        expires: expires,
                    });
                    return ok(asDeclared(created, CREATED_API_KEY_SCHEMA) as Record<string, unknown>);
                },
            },
            refusals: KEY_REFUSALS,
            made: `check the keys page at ${KEYS_URL}`,
        },
        {
            group: 'apiKeys',
            def: {
                tool: {
                    name: 'rotate_api_key',
                    title: 'Rotate this API key',
                    description: 'Replace the secret of the API key this server is running on and return the new '
                        + '`key`. The old key stops working at once, so every further call on this server will fail '
                        + 'until the person saves the new key in their MCP client config and restarts the server. '
                        + `${ASK_FIRST} Tell them before calling that the new key must be saved in their client `
                        + 'config right away, and that the new secret stays in this conversation. Needs a key with '
                        + '"Make narrower keys" (`apikeys.create`).',
                    inputSchema: jsonSchema(NO_INPUT),
                    outputSchema: CREATED_API_KEY_SCHEMA as Tool['outputSchema'],
                    annotations: {
                        readOnlyHint: false,
                        destructiveHint: true,
                        idempotentHint: false,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    NO_INPUT.parse(args);
                    const rotated = await apiKeys.rotateSelf();
                    return ok(asDeclared(rotated, CREATED_API_KEY_SCHEMA) as Record<string, unknown>);
                },
            },
            refusals: KEY_REFUSALS,
            made: 'check whether this key still works with `my_entitlement`, and if it returns unauthorized, read '
                + `the new secret at ${KEYS_URL}`,
        },
        {
            group: 'apiKeys',
            def: {
                tool: {
                    name: 'revoke_api_key',
                    title: 'Revoke this API key',
                    description: 'Permanently revoke the API key this server is running on. It stops working at once, '
                        + 'every further call on this server will fail, and it cannot be undone. Keys that this key '
                        + `created are not revoked. ${ASK_FIRST} Needs a key with "Make narrower keys" `
                        + '(`apikeys.create`).',
                    inputSchema: jsonSchema(NO_INPUT),
                    outputSchema: objectSchema({
                        revoked: { type: 'boolean', description: 'Always true once the key is revoked.' },
                    }, ['revoked']),
                    annotations: {
                        readOnlyHint: false,
                        destructiveHint: true,
                        idempotentHint: true,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    NO_INPUT.parse(args);
                    await apiKeys.revokeSelf();
                    return ok({ revoked: true });
                },
            },
            refusals: KEY_REFUSALS,
            made: 'check whether this key still works with `my_entitlement`',
        },
        {
            group: 'plans',
            def: {
                tool: {
                    name: 'list_plans',
                    title: 'List plans and payment links',
                    description: 'The paid plans on sale with their prices, monthly quotas, overage rates and '
                        + 'payment links, plus the organization\'s current plan and any scheduled change. Opening a '
                        + '`payment_url` takes a member who manages billing to the console to review and pay for '
                        + 'this organization; this tool makes no payment and changes nothing. When `blocked_by` is '
                        + 'set (`BILLING` or `MANAGED`), no price has a link and a member needs to open Billing in '
                        + 'the console. Works with any active API key.',
                    inputSchema: jsonSchema(NO_INPUT),
                    outputSchema: BILLING_PLANS_SCHEMA as Tool['outputSchema'],
                    annotations: {
                        readOnlyHint: true,
                        destructiveHint: false,
                        idempotentHint: true,
                        openWorldHint: false,
                    },
                },
                handler: async (args) => {
                    NO_INPUT.parse(args);
                    const plans = await billing.plans();
                    return ok(asDeclared(plans, BILLING_PLANS_SCHEMA) as Record<string, unknown>);
                },
            },
            refusals: PLAN_REFUSALS,
        },
    ];
    return defs
        .filter(({ group }) => enabled[group])
        .map(({ def, refusals, made }) => ({
            tool: def.tool,
            handler: async (args, call): Promise<CallToolResult> => {
                try {
                    return await def.handler(args, call);
                } catch (err) {
                    return explainAccount(err, refusals, made);
                }
            },
        }));
}

const USAGE_REFUSALS: Readonly<Record<string, string>> = {
    FORBIDDEN: `this API key may not read usage. Someone who manages the organization's keys can give it the right `
        + `in the console, ${KEYS_URL}, by ticking "See usage" on the key. Ask the person to, then try again.`,
    INVALID: 'a parameter was invalid. `errors` names each one and what is wrong with it.',
    TOO_SOON: 'the organization has made too many distinct usage queries in the last minute. Wait for '
        + '`retry_after_seconds` before you try again.',
};

const LIST_ALERT_REFUSALS: Readonly<Record<string, string>> = {
    FORBIDDEN: `this API key may not list usage alerts. Someone can give it "See usage" or "Manage usage alerts" in `
        + `the console, ${KEYS_URL}. Ask the person to, then try again.`,
};

const ALERT_REFUSALS: Readonly<Record<string, string>> = {
    FORBIDDEN: `this API key may not manage usage alerts. Someone who may change organization settings can give it `
        + `the right in the console, ${KEYS_URL}, by ticking "Manage usage alerts" on the key. Ask the person to, `
        + 'then try again.',
    INVALID: 'nothing was saved. `errors` names each field and what is wrong with it.',
    NOT_FOUND: 'no such usage alert. `list_usage_alerts` has the alerts\' IDs.',
    LIMIT_REACHED: 'the organization already has as many usage alerts as it may. Change an existing one or delete '
        + 'one with `delete_usage_alert`.',
    DUPLICATE_THRESHOLD: 'an alert at this `threshold_pct` already exists. `list_usage_alerts` lists it.',
};

const KEY_REFUSALS: Readonly<Record<string, string>> = {
    FORBIDDEN: `this API key may not create, rotate or revoke keys. Someone who manages the organization's keys can `
        + `give it the right in the console, ${KEYS_URL}, by ticking "Make narrower keys" on the key. Ask the person `
        + 'to, then try again.',
    EXCEEDS_KEY: 'the new key asked for more than the calling key allows. `errors` lists what exceeded it: '
        + '`allowed_scopes:<scope>` (account permissions cannot be passed on), `allowed_cidrs:OUTSIDE_KEY` or '
        + '`expires:AFTER_KEY`.',
    INVALID: 'no key was created. `errors` names each field and what is wrong with it.',
    LIMIT_REACHED: 'the organization already has 50 keys created by other keys (counting active keys and keys created '
        + `in the last 24 hours). Revoke unused ones at ${KEYS_URL}.`,
    TOO_SOON: 'another key in the organization is being created right now. Wait for `retry_after_seconds` before you '
        + 'try again.',
};

const PLAN_REFUSALS: Readonly<Record<string, string>> = {
    INVALID: 'the request was refused. `errors` says why.',
};

interface DeclaredSeries {
    value: string;
    label: string;
    total: number;
    points: unknown[];
}

function boundUsageSeries(body: Record<string, unknown>): Record<string, unknown> {
    const series = body['series'] as DeclaredSeries[];
    const pointsTotal = series.reduce((sum, s) => sum + s.points.length, 0);
    if (pointsTotal <= USAGE_POINTS_BUDGET && series.length <= USAGE_SERIES_SHOWN) {
        return body;
    }
    const kept = [...series]
        .sort((a, b) => b.total - a.total)
        .slice(0, USAGE_SERIES_SHOWN)
        .map((s) => ({
            ...s,
            points: s.points.length > USAGE_POINTS_PER_SERIES ? s.points.slice(-USAGE_POINTS_PER_SERIES) : s.points,
        }));
    const pointsShown = kept.reduce((sum, s) => sum + s.points.length, 0);
    return {
        truncated: {
            series_shown: kept.length,
            series_total: series.length,
            points_shown: pointsShown,
            points_total: pointsTotal,
            note: `Kept the top ${kept.length} of ${series.length} series by total and at most the last `
                + `${USAGE_POINTS_PER_SERIES} points of each (${pointsShown} of ${pointsTotal} points). Narrow `
                + '`since`/`until` or pass `detail: "full"` for every series and point.',
        },
        ...body,
        series: kept,
    };
}
