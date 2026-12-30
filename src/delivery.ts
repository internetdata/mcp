import { z } from 'zod';

import type { InternetData } from '@internetdata/internetdata';
import type { CallToolResult, Tool } from '@modelcontextprotocol/server';

import type { ClientError } from './results.js';
import type { ObjectSchema } from './schema.gen.js';
import type { ToolCall, ToolDef } from './tools.js';

import { asClientError, FORMATS, jsonSchema, objectSchema, ok, toolError, WELL_FORMED } from './results.js';
import {
    DELIVERY_DESTINATION_SCHEMA, DELIVERY_EVENTS_SCHEMA, DELIVERY_FIELDS, DELIVERY_HISTORY_SCHEMA, DELIVERY_KINDS,
    DELIVERY_LIMITS_SCHEMA, DELIVERY_MODES, DELIVERY_NAME_MAX, DELIVERY_NOW_SCHEMA, DELIVERY_PAGE_DEFAULT,
    DELIVERY_PAGE_MAX, DELIVERY_RETENTION_MAX, DELIVERY_RETENTION_MIN, DELIVERY_SETUP_SCHEMA, DELIVERY_TEST_SCHEMA,
} from './schema.gen.js';

// The tools that have each new build of a database sent somewhere. They change the organization's account, and an
// assistant reads that a change has to be asked for from a tool's hints and its description alone.

const ID = z.guid().describe('The destination\'s `id`, from `list_deliveries`.');

const LIST_INPUT = z.strictObject({
    id: ID.optional().describe('One destination, answered with the `setup` its side needs. Leave it out for all of them.'),
});

const HISTORY_INPUT = z.strictObject({
    id: ID.optional().describe('One destination\'s history. Leave it out for every destination\'s.'),
    limit: z.number().int().min(1).max(DELIVERY_PAGE_MAX).default(DELIVERY_PAGE_DEFAULT).describe(
        'How many to answer, newest first.'),
    page: z.number().int().min(1).optional().describe('The page of attempts, from 1.'),
    webhook_events: z.boolean().default(false).describe('For a webhook, which `id` has to name: the events sent to it, '
        + 'each with what its endpoint answered, in place of the attempts.'),
    before: WELL_FORMED.optional().describe('For older webhook events, `next` of the answer before.'),
}).superRefine(({ id, page, webhook_events, before }, ctx) => {
    const refuse = (path: string, message: string): void => {
        ctx.addIssue({ code: 'custom', path: [path], message: message });
    };
    if (webhook_events && id === undefined) {
        refuse('id', 'webhook_events needs the webhook\'s id');
    }
    if (webhook_events && page !== undefined) {
        refuse('page', 'webhook events have no pages: pass `next` of the answer before as `before`');
    }
    if (!webhook_events && before !== undefined) {
        refuse('before', 'only webhook_events takes it: pass `page` for older attempts');
    }
});

const SAVE_INPUT = z.strictObject({
    id: ID.optional().describe('The destination to change. Leave it out to add one.'),
    kind: z.enum(DELIVERY_KINDS).optional().describe(`${DELIVERY_FIELDS.kind} Only to add one, which needs it.`),
    name: WELL_FORMED.min(1).max(DELIVERY_NAME_MAX).optional().describe(`${DELIVERY_FIELDS.name} Needed to add one.`),
    config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional()
        .describe(DELIVERY_FIELDS.config),
    secret: z.record(z.string(), z.string()).optional().describe(DELIVERY_FIELDS.secret),
    sas_url: z.string().optional().describe(DELIVERY_FIELDS.sas_url),
    mode: z.enum(DELIVERY_MODES).optional().describe(DELIVERY_FIELDS.mode),
    retention_days: z.number().int().min(DELIVERY_RETENTION_MIN).max(DELIVERY_RETENTION_MAX).nullable().optional()
        .describe(DELIVERY_FIELDS.retention_days),
    files: z.array(z.strictObject({
        dataset_id: WELL_FORMED.describe('A versioned ID, from `versions[].id` in `list_databases`: `bogon_ip_v1`.'),
        format: FORMATS.describe('A webhook is told of every format, whichever is given.'),
    })).optional().describe(DELIVERY_FIELDS.files),
    reset_host_key: z.boolean().optional().describe(`${DELIVERY_FIELDS.reset_host_key} Only to change one.`),
}).superRefine(({ id, kind, name, reset_host_key, ...rest }, ctx) => {
    const refuse = (path: string, message: string): void => {
        ctx.addIssue({ code: 'custom', path: [path], message: message });
    };
    if (id === undefined) {
        if (kind === undefined) {
            refuse('kind', 'a new destination needs its kind; to change one, pass its id');
        }
        if (name === undefined) {
            refuse('name', 'a new destination needs a name; to change one, pass its id');
        }
        if (reset_host_key !== undefined) {
            refuse('reset_host_key', 'a new destination has no host key to forget');
        }
        return;
    }
    if (kind !== undefined) {
        refuse('kind', 'a destination keeps its kind: leave it out, or add another without an id');
    }
    if (![name, reset_host_key, ...Object.values(rest)].some((v) => v !== undefined)) {
        refuse('id', 'pass what to change beside it');
    }
});

const TEST_INPUT = z.strictObject({ id: ID });

const CONTROL_INPUT = z.strictObject({
    id: ID,
    action: z.enum(['activate', 'pause', 'resume', 'send_changed', 'send_all', 'resend_event']).describe(
        '`activate` starts a tested draft: each chosen database is sent within about a minute, then every new build. '
        + '`pause` stops an active one, and `resume` starts it again with what changed meanwhile. `send_changed` '
        + 'sends now what has changed, and `send_all` every file again, at most once an hour. `resend_event` sends '
        + 'one webhook event again.'),
    msg_id: z.string().regex(/^[\w-]+$/).optional().describe('For `resend_event`: the event\'s `msg_id`, from '
        + '`delivery_history` with `webhook_events`.'),
}).superRefine(({ action, msg_id }, ctx) => {
    if ((action === 'resend_event') !== (msg_id !== undefined)) {
        ctx.addIssue({ code: 'custom', path: ['msg_id'], message: 'goes with resend_event, which needs it' });
    }
});

const DELETE_INPUT = z.strictObject({ id: ID });

const SECRET_INPUT = z.strictObject({
    id: ID,
    rotate: z.boolean().default(false).describe('Replace the secret, and answer the new one. Events verify against the '
        + 'old one for another 24 hours.'),
});

const ASK_FIRST = 'It changes the organization\'s account, so say what it will do and get a yes first.';

const DESTINATION_ANSWER = objectSchema({
    destination: DELIVERY_DESTINATION_SCHEMA,
    setup: DELIVERY_SETUP_SCHEMA,
    signing_secret: { type: 'string', description: 'A new webhook\'s, which its endpoint verifies each event with.' },
}, ['destination', 'setup']);

export function deliveryTools(client: InternetData): ToolDef[] {
    const { delivery } = client;
    const defs: ToolDef[] = [
        {
            tool: {
                name: 'list_deliveries',
                title: 'List database deliveries',
                description: 'Where this organization has new database builds sent: each destination with its '
                    + 'place, `state`, chosen databases, last success and last error, and how many of each kind it '
                    + 'may have. With `id`, that destination and its `setup`, what the storage\'s side needs. A '
                    + 'draft\'s `next` is the step it waits for. No credential is ever in the answer.',
                inputSchema: jsonSchema(LIST_INPUT),
                outputSchema: objectSchema({
                    destinations: { type: 'array', items: DELIVERY_DESTINATION_SCHEMA },
                    limits: DELIVERY_LIMITS_SCHEMA,
                    setup: DELIVERY_SETUP_SCHEMA,
                }, ['destinations']),
                annotations: {
                    readOnlyHint: true,
                    destructiveHint: false,
                    idempotentHint: true,
                    openWorldHint: false,
                },
            },
            handler: async (args) => {
                const { id } = LIST_INPUT.parse(args);
                if (id !== undefined) {
                    const { destination, setup } = await delivery.get(id);
                    return ok({ destinations: [destinationOf(destination)], setup: setup });
                }
                const { destinations, limits } = await delivery.list();
                return ok({
                    destinations: destinations.map(destinationOf),
                    limits: asDeclared(limits, DELIVERY_LIMITS_SCHEMA),
                });
            },
        },
        {
            tool: {
                name: 'delivery_history',
                title: 'Database delivery history',
                description: 'What was sent in the last 90 days and what failed, newest first: each attempt with its '
                    + 'database, build, `outcome` and error. Use it to say whether a delivery arrived, or why one '
                    + 'didn\'t. For a webhook, `webhook_events: true` answers the events sent to it and what its '
                    + 'endpoint said to each.',
                inputSchema: jsonSchema(HISTORY_INPUT),
                outputSchema: objectSchema({
                    ...DELIVERY_HISTORY_SCHEMA.properties,
                    events: DELIVERY_EVENTS_SCHEMA.properties!['attempts'],
                    next: DELIVERY_EVENTS_SCHEMA.properties!['next'],
                }, []),
                annotations: {
                    readOnlyHint: true,
                    destructiveHint: false,
                    idempotentHint: false,
                    openWorldHint: false,
                },
            },
            handler: async (args) => {
                const { id, limit, page, webhook_events, before } = HISTORY_INPUT.parse(args);
                if (webhook_events) {
                    const answer = asDeclared(await delivery.webhookAttempts(id!, { limit: limit, iterator: before }),
                        DELIVERY_EVENTS_SCHEMA) as { attempts: unknown; next: unknown };
                    return ok({ events: answer.attempts, next: answer.next });
                }
                const history = await delivery.history({ destinationId: id, page: page, pageSize: limit });
                return ok(asDeclared(history, DELIVERY_HISTORY_SCHEMA) as Record<string, unknown>);
            },
        },
        {
            tool: {
                name: 'save_delivery',
                title: 'Add or change a database delivery',
                description: 'Have each new build of the databases you choose sent to the person\'s own storage '
                    + '(Amazon S3, S3-compatible, Google Cloud Storage, Azure Blob, SFTP, FTPS), or a webhook told of '
                    + `it. ${ASK_FIRST} Without \`id\` it adds a destination, a draft that receives nothing until `
                    + 'it is tested and activated. With `id` it changes that one: what you leave out stays, `config` '
                    + 'replaces the whole old one, and a new place or credential makes it a draft again.\n\n'
                    + 'The answer says what comes next. `setup` is what the storage\'s side needs, such as a role\'s '
                    + 'policies or the account to grant: do it with the person\'s own `aws`, `gcloud` or `az`, or hand '
                    + 'it to them whole. `destination.next` is the step after: `configure` and `choose_files` are '
                    + 'this tool again, `test` is `test_delivery`, `activate` is `control_delivery`.\n\n'
                    + 'A `secret` or `sas_url` you pass, and a new webhook\'s `signing_secret` in the answer, stay in '
                    + 'this conversation, so say that before you ask for one. Amazon S3 by role, Google Cloud '
                    + 'Storage and SFTP by key need none.',
                inputSchema: jsonSchema(SAVE_INPUT),
                outputSchema: DESTINATION_ANSWER,
                annotations: {
                    readOnlyHint: false,
                    // A change of place stops the deliveries to the old one.
                    destructiveHint: true,
                    idempotentHint: false,
                    openWorldHint: false,
                },
            },
            handler: async (args) => {
                const { id, kind, name, sas_url, retention_days, files, reset_host_key, ...rest } = SAVE_INPUT.parse(args);
                const fields = {
                    ...rest,
                    sasUrl: sas_url,
                    retentionDays: retention_days,
                    files: files?.map((f) => ({ datasetId: f.dataset_id, format: f.format })),
                };
                const saved = id === undefined
                    ? await delivery.create({ ...fields, kind: kind!, name: name! })
                    : await delivery.update(id, { ...fields, name: name, resetHostKey: reset_host_key });
                return ok({
                    destination: destinationOf(saved.destination),
                    setup: saved.setup,
                    ...(saved.signingSecret !== undefined && { signing_secret: saved.signingSecret }),
                });
            },
        },
        {
            tool: {
                name: 'test_delivery',
                title: 'Test a database delivery',
                description: 'Check a destination end to end before it is activated: a small file is written to the '
                    + 'storage and removed, or a webhook is sent a `database.test` event. Do the `setup` first. It '
                    + 'can take 90 seconds. `ok` says whether it passed, and `steps` which one failed and why. An '
                    + 'organization has a limited number of tests an hour, so fix what a step names before you test '
                    + 'again. A new cloud grant can take a minute to count. Should the call be cut off, '
                    + '`delivery_history` has how the test went.',
                inputSchema: jsonSchema(TEST_INPUT),
                outputSchema: DELIVERY_TEST_SCHEMA as Tool['outputSchema'],
                annotations: {
                    readOnlyHint: false,
                    destructiveHint: false,
                    idempotentHint: false,
                    openWorldHint: true,
                },
            },
            handler: async (args, call) => {
                const { id } = TEST_INPUT.parse(args);
                const tested = await stillRunning(call, delivery.test(id));
                return ok(asDeclared(tested, DELIVERY_TEST_SCHEMA) as Record<string, unknown>);
            },
        },
        {
            tool: {
                name: 'control_delivery',
                title: 'Start, pause or send a database delivery',
                description: 'Start a tested destination, pause or resume one, or send files to it now. '
                    + `${ASK_FIRST} An active destination is sent every new build of its databases from then on, and `
                    + 'by default each build replaces the file before it. Activating one emails the members who '
                    + 'manage deliveries. Afterwards `delivery_history` says what arrived.',
                inputSchema: jsonSchema(CONTROL_INPUT),
                outputSchema: objectSchema({
                    action: { type: 'string', description: 'What was done.' },
                    destination: DELIVERY_DESTINATION_SCHEMA,
                    ...DELIVERY_NOW_SCHEMA.properties,
                }, ['action']),
                annotations: {
                    readOnlyHint: false,
                    // A pause stops the deliveries, and a build sent replaces the file before it.
                    destructiveHint: true,
                    idempotentHint: false,
                    openWorldHint: true,
                },
            },
            handler: async (args) => {
                const { id, action, msg_id } = CONTROL_INPUT.parse(args);
                switch (action) {
                    case 'activate':
                    case 'pause':
                    case 'resume': {
                        const { destination } = await delivery[action](id);
                        return ok({ action: action, destination: destinationOf(destination) });
                    }
                    case 'send_changed':
                    case 'send_all': {
                        const { due } = await delivery.deliverNow(id, { full: action === 'send_all' });
                        return ok({ action: action, ...(due !== undefined && { due: due }) });
                    }
                    case 'resend_event':
                        await delivery.resendWebhook(id, msg_id!);
                        return ok({ action: action });
                }
            },
        },
        {
            tool: {
                name: 'delete_delivery',
                title: 'Delete a database delivery',
                description: 'Delete a destination, so nothing more is sent to it. Files already delivered stay where '
                    + `they are. ${ASK_FIRST} It can't be undone: to stop for a while, pause it with `
                    + '`control_delivery`.',
                inputSchema: jsonSchema(DELETE_INPUT),
                outputSchema: objectSchema({
                    deleted: { type: 'string', description: 'The ID of the destination that is gone.' },
                }, ['deleted']),
                annotations: {
                    readOnlyHint: false,
                    destructiveHint: true,
                    idempotentHint: true,
                    openWorldHint: false,
                },
            },
            handler: async (args) => {
                const { id } = DELETE_INPUT.parse(args);
                await delivery.delete(id);
                return ok({ deleted: id });
            },
        },
        {
            tool: {
                name: 'delivery_secret',
                title: 'A webhook\'s signing secret',
                description: 'The secret a webhook\'s endpoint verifies each event with, or with `rotate: true` a new '
                    + 'one in its place. The secret stays in this conversation, so ask before you show it, and put '
                    + 'it straight where the endpoint reads it. Rotating changes the organization\'s account: get a '
                    + 'yes first, since an endpoint left on the old secret refuses every event after 24 hours.',
                inputSchema: jsonSchema(SECRET_INPUT),
                outputSchema: objectSchema({ signing_secret: { type: 'string' } }, ['signing_secret']),
                annotations: {
                    readOnlyHint: false,
                    destructiveHint: true,
                    idempotentHint: false,
                    openWorldHint: false,
                },
            },
            handler: async (args) => {
                const { id, rotate } = SECRET_INPUT.parse(args);
                // The API can rotate a secret and fail to read it back, and rotating again would replace it twice.
                const secret = rotate ? await delivery.rotateSecret(id) : undefined;
                return ok({ signing_secret: secret ?? await delivery.secret(id) });
            },
        },
    ];
    return defs.map((d) => ({ tool: d.tool, handler: explaining(d) }));
}

const KEY_RIGHT = 'this API key may not manage deliveries. Someone who may manage them can give it the right in the '
    + 'console, https://app.internetdata.io/api/keys, by ticking "Manage database delivery" on the key. Ask the person '
    + 'to, then try again.';

// What the API's own word for a refusal asks the model to do, where the word alone doesn't say.
const REFUSALS: Readonly<Record<string, string>> = {
    FORBIDDEN: KEY_RIGHT,
    INVALID: 'nothing was saved. `errors` names each field and what is wrong with it.',
    LIMIT_REACHED: 'the organization already has as many destinations of this kind as it may, `limit`. Change the one '
        + 'it has, or ask the person which to delete.',
    NOT_FOUND: 'no such destination or event. `list_deliveries` has the destinations\' IDs.',
    NOT_VERIFIED: 'it needs databases chosen with `save_delivery`, then a `test_delivery` that passes on its present '
        + 'settings.',
    NOT_CONFIGURED: 'the webhook has no `url` yet. Give it one with `save_delivery`.',
    WRONG_STATE: 'the destination\'s present `state` doesn\'t allow it. Read it with `list_deliveries`.',
    WRONG_KIND: 'only a webhook has events and a signing secret, and only storage is sent files.',
    PAUSED_BY_US: 'InternetData paused this destination. The person has to write to support to start it again.',
    TOO_SOON: 'the hour\'s tests are used up, or every file was sent less than an hour ago. Wait for '
        + '`retry_after_seconds` before you try again.',
};

// Where to see whether a change was made, for one whose answer was lost.
const MADE: Readonly<Record<string, string>> = {
    save_delivery: 'read `list_deliveries`',
    test_delivery: 'read `delivery_history`, which has every test',
    control_delivery: 'read the destination\'s `state` in `list_deliveries`, and what was sent in `delivery_history`, '
        + 'with `webhook_events` for an event,',
    delete_delivery: 'read `list_deliveries`',
    delivery_secret: 'call this without `rotate`, which answers the secret now in force. Do that',
};

/** A delivery tool's failures in words a model can act on. */
function explaining({ tool, handler }: ToolDef): ToolDef['handler'] {
    return async (args, call): Promise<CallToolResult> => {
        try {
            return await handler(args, call);
        } catch (err) {
            const known = asClientError(err);
            const changes = tool.name !== 'delivery_secret' || args['rotate'] === true;
            return toolError(known === undefined ? err : explained(known, changes ? MADE[tool.name] : undefined));
        }
    };
}

// An MCP client gives up on a call after a minute of silence unless it is told that the work goes on.
const PROGRESS_MS = 10_000;

async function stillRunning<T>(call: ToolCall | undefined, work: Promise<T>): Promise<T> {
    const { notify, _meta: meta } = call?.ctx.mcpReq ?? {};
    const token = meta?.progressToken;
    if (notify === undefined || token === undefined) {
        return await work;
    }
    let told = 0;
    const telling = setInterval(() => {
        told += 1;
        // A caller that has gone hears nothing, and the test runs to its end all the same.
        notify({ method: 'notifications/progress', params: { progressToken: token, progress: told } }).catch(() => {});
    }, PROGRESS_MS);
    try {
        return await work;
    } finally {
        clearInterval(telling);
    }
}

function explained(err: ClientError, made: string | undefined): ClientError {
    const { kind, message, status, retryable, retryAfterSeconds, errors, limit } = err;
    const said = {
        name: 'InternetDataError', kind: kind, message: message, status: status, retryable: retryable,
        retryAfterSeconds: retryAfterSeconds, errors: errors, limit: limit,
    };
    // One that was cut off may have been carried out, and sent again it would be done twice.
    if (made !== undefined && retryable === true && kind !== 'rate_limited') {
        return {
            ...said, retryable: false,
            message: `${message}. It may have gone through all the same: ${made} before you try again.`,
        };
    }
    const means = Object.hasOwn(REFUSALS, message) ? REFUSALS[message] : undefined;
    return means === undefined ? said : { ...said, message: `${message}: ${means}` };
}

function destinationOf(destination: object): unknown {
    return asDeclared(destination, DELIVERY_DESTINATION_SCHEMA);
}

/**
 * An answer in the names its schema declares. The client SDK hands an account answer's members over in camelCase,
 * and the keys of an open map, such as `config`, as the API served them.
 */
function asDeclared(value: unknown, schema: Partial<ObjectSchema>): unknown {
    if (value === null || typeof value !== 'object') {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((entry) => asDeclared(entry, schema['items'] as Partial<ObjectSchema>));
    }
    const { properties, additionalProperties: each } = schema;
    if (properties !== undefined) {
        const members = value as Record<string, unknown>;
        return Object.fromEntries(Object.entries(properties).flatMap(([name, member]) => {
            const held = members[name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())];
            return held === undefined ? [] : [[name, asDeclared(held, member)]];
        }));
    }
    if (typeof each !== 'object') {
        return value;
    }
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, asDeclared(entry, each as object)]));
}
