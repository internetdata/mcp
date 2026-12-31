import { z } from 'zod';

import { DATABASE_FORMATS } from '@internetdata/internetdata';

import type { DatabaseFormat } from '@internetdata/internetdata';
import type { CallToolResult, Tool } from '@modelcontextprotocol/server';

import type { ObjectSchema } from './schema.gen.js';

// What every tool's schemas and answers are made with, a refusal's included.

// The formats come from the SDK's own exported vocabulary rather than a literal
// here. It is typed by the union generated from the spec, so a format this
// package spells wrong does not compile, and one the API adds arrives with a
// version bump instead of a silent divergence. The tuple cast is about z.enum
// wanting a non-empty tuple, not a claim about the wire.
export const FORMATS = z.enum([...DATABASE_FORMATS] as [DatabaseFormat, ...DatabaseFormat[]]);

// The client SDK refuses such text too, but under its own option's name, which no tool takes.
export const WELL_FORMED = z.string().refine((text) => text.isWellFormed(),
    'must be well-formed Unicode, with no lone surrogate');

// What a capped lookup tells the model, in place of the answer it would read as whole. The API
// refuses a spent quota with a 429 instead since 2026-12-04, but the client SDK still raises on an
// answer whose `cap_reached` is true. It names no figure and no plan.
const CAPPED_MESSAGE = 'This organization\'s quota is used up, so the API answered with the '
    + 'basics alone, in `result`. It is not a full answer: a field missing from it was never '
    + 'checked, and its absence is no negative result. Tell the user, rather than answering from the '
    + 'basics as if they were the whole answer.';

/**
 * The serialized structured content IS the text block, rather than a prose
 * summary beside it. The coverage note lives inside the structure, so writing
 * it once puts it in front of both a client that reads `structuredContent` and
 * one that only renders `content`.
 *
 * The text keeps the order given, and an assistant cuts a long one and shows the
 * model its start. So what the answer cannot be read without goes ahead of it:
 * `coverage`, the note first, and `truncated`.
 */
export function ok(structured: Record<string, unknown>): CallToolResult {
    return {
        content: [{ type: 'text', text: JSON.stringify(structured) }],
        structuredContent: structured,
    };
}

/**
 * An error carries no `structuredContent`, deliberately.
 *
 * A tool that declares an `outputSchema` has every structured result validated
 * against it by the client, and an error is not shaped like a success - so
 * attaching one turns a readable failure into a protocol error the model cannot
 * act on. The text block is what it reads instead.
 */
// A capped lookup is an error too, so a model tells its user rather than reading the basics as the
// whole answer, and the text carries those basics as `result`.
export function toolError(err: unknown): CallToolResult {
    const known = asClientError(err);
    const basics = known === undefined ? undefined : cappedBasics(known);
    const body = { error: errorDetail(err), ...(basics && { result: basics }) };
    return {
        content: [{ type: 'text', text: JSON.stringify(body) }],
        isError: true,
    };
}

function errorDetail(err: unknown): Record<string, unknown> {
    const known = asClientError(err);
    if (known !== undefined) {
        const message = cappedBasics(known) === undefined ? inToolNames(known.message) : CAPPED_MESSAGE;
        return {
            kind: known.kind,
            message: message,
            retryable: known.retryable === true,
            ...(known.errors !== undefined && { errors: known.errors }),
            ...(known.limit !== undefined && { limit: known.limit }),
            ...(known.retryAfterSeconds !== undefined && { retry_after_seconds: known.retryAfterSeconds }),
        };
    }
    const rejected = asZodError(err);
    if (rejected !== undefined) {
        // The MODEL's own mistake, and the one failure it can fix unaided - so
        // it must not arrive as `internal`, which reads as "the server broke"
        // and invites an identical retry. zod's formatter names the field and
        // what was expected; the raw `issues` array is JSON a model has to
        // decode before it can act on it.
        return {
            kind: 'invalid_argument',
            message: rejectionMessage(rejected),
            retryable: false,
        };
    }
    return { kind: 'internal', message: err instanceof Error ? err.message : String(err) };
}

// zod reports an array argument one issue per bad element, so listing every issue would
// turn a megabyte of numbers passed as `ips` into tens of megabytes of error text. The
// first few say as much.
const ISSUES_LISTED = 10;

function rejectionMessage(rejected: z.ZodError): string {
    const listed = z.prettifyError({ issues: rejected.issues.slice(0, ISSUES_LISTED) });
    const unlisted = rejected.issues.length - ISSUES_LISTED;
    if (unlisted <= 0) {
        return listed;
    }
    return `${listed}\n... and ${unlisted} more ${unlisted === 1 ? 'issue' : 'issues'}`;
}

/**
 * Recognizes an `InternetDataError`, or a subclass of it, by SHAPE, not by `instanceof`.
 *
 * This package and whatever mounts it can each end up with their own copy of
 * the `@internetdata/internetdata` module - the hosted service depends on both -
 * and two copies of one class are two identities, so `instanceof` silently
 * returns false and every upstream failure degrades to a generic `internal`. A
 * caller then sees "internal" for what was really `forbidden`, and loses the
 * `retryable` flag that decides whether trying again is worth anything.
 */
export function asClientError(err: unknown): ClientError | undefined {
    if (err === null || typeof err !== 'object') {
        return undefined;
    }
    const e = err as Partial<ClientError> & { name?: unknown };
    if (!CLIENT_ERROR_NAMES.has(e.name) || typeof e.kind !== 'string') {
        return undefined;
    }
    return e as ClientError;
}

// Each subclass names itself: from client SDK 3.1.0 a capped answer raises a
// `CappedAnswerError`, which a match on the base name alone reads as `internal`.
const CLIENT_ERROR_NAMES: ReadonlySet<unknown> = new Set(['InternetDataError', 'CappedAnswerError']);

export interface ClientError {
    kind: string;
    message: string;
    status?: number;
    retryable?: boolean;
    retryAfterSeconds?: number;
    /** What an account call refused, one `field:CODE` each. */
    errors?: string[];
    /** The organization's limit an account call met. */
    limit?: number;
    /** The answer a capped lookup raised with: its basics, the API's names under `raw`. */
    result?: { raw: object };
}

/** The basics a capped lookup answered, which raised `quota_exceeded` with them as its result. */
export function cappedBasics(err: ClientError): Record<string, unknown> | undefined {
    if (err.kind !== 'quota_exceeded' || err.result === undefined) {
        return undefined;
    }
    return wireBody(err.result);
}

/**
 * Recognizes a rejected ARGUMENT by shape, for the same reason `asClientError`
 * does: zod is a peer of two packages here and each may resolve its own copy,
 * so `instanceof z.ZodError` would quietly miss one and report a fixable
 * argument error as an unfixable internal one.
 */
function asZodError(err: unknown): z.ZodError | undefined {
    if (err === null || typeof err !== 'object') {
        return undefined;
    }
    const e = err as { name?: unknown; issues?: unknown };
    if (e.name !== 'ZodError' || !Array.isArray(e.issues)) {
        return undefined;
    }
    return err as z.ZodError;
}

// One zod declaration yields both the published schema and the runtime parse, so
// a cap advertised to a client is the same cap the handler enforces.
export function jsonSchema(schema: z.ZodType): Tool['inputSchema'] {
    const out = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
    delete out['$schema'];
    return { ...out, type: 'object' } as Tool['inputSchema'];
}

export function objectSchema(properties: Record<string, unknown>, required: string[]): Tool['outputSchema'] {
    return {
        type: 'object',
        properties: properties,
        required: required,
    } as Tool['outputSchema'];
}

// The client SDK's messages name its own methods, and a model has only the tools they stand for.
export function inToolNames(message: string): string {
    return message.replace(/\blookupAsn\b/g, 'lookup_asn').replace(/\blookupDomain\b/g, 'lookup_domain');
}

/**
 * The answer in the names the API publishes, which is what a model has read the
 * docs in and what this server's `outputSchema` declares. The SDK keeps it as
 * `raw`, a bogon's included: it answers one locally in the shape the API answers
 * one on a paid plan, every flag false and every detail empty.
 */
export function wireBody(answer: { raw: object }): Record<string, unknown> {
    return answer.raw as Record<string, unknown>;
}

/** Shared confirmation sentence for every tool that mutates the organization's account. */
export const ASK_FIRST = 'It changes the organization\'s account, so say what it will do and get a yes first.';

/**
 * Turns an account tool's error into words a model can act on. A mutating call whose answer was lost is never
 * offered for a retry, since the server may already have applied it, and tells the model where to check instead.
 */
export function explainAccount(
    err: unknown, refusals: Readonly<Record<string, string>>, made?: string,
): CallToolResult {
    const known = asClientError(err);
    if (known === undefined) {
        return toolError(err);
    }
    const { kind, message, status, retryable, retryAfterSeconds, errors, limit } = known;
    const said: ClientError & { name: string } = {
        name: 'InternetDataError', kind: kind, message: message, status: status, retryable: retryable,
        retryAfterSeconds: retryAfterSeconds, errors: errors, limit: limit,
    };
    if (made !== undefined && retryable === true && kind !== 'rate_limited') {
        return toolError({
            ...said,
            retryable: false,
            message: `${message}. It may have gone through all the same: ${made} before you try again.`,
        });
    }
    const means = Object.hasOwn(refusals, message) ? refusals[message] : undefined;
    return toolError(means === undefined ? said : { ...said, message: `${message}: ${means}` });
}

/**
 * An answer in the names its schema declares. The client SDK hands an account answer's members over in camelCase,
 * and the keys of an open map, such as `config`, as the API served them.
 */
export function asDeclared(value: unknown, schema: Partial<ObjectSchema>): unknown {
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
