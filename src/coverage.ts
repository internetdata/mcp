import {
    ASN_LOOKUP_GATED_MEMBERS, ASN_LOOKUP_MEMBERS, DOMAIN_LOOKUP_GATED_MEMBERS, DOMAIN_LOOKUP_MEMBERS,
    LOOKUP_DETAIL_MEMBERS, LOOKUP_GATED_MEMBERS, LOOKUP_MEMBERS,
} from './schema.gen.js';

/**
 * What a lookup answer did and did not cover.
 *
 * The API's contract is that a missing member means "not in this plan", never
 * "we checked and found nothing". A model reading a served body cannot tell the
 * two apart and will report an absent `is_vpn` as a negative finding, so every
 * answer carries this alongside it.
 */
export interface Coverage {
    /** Members the API returned, so they were actually checked. */
    included: string[];
    /** Members this plan does not buy. Absent, not false. */
    not_included: string[];
    note: string;
}

/** Which lookup an answer came from: an address, an AS or a domain. */
export type LookupKind = 'ip' | 'asn' | 'domain';

interface KindMembers {
    members: readonly string[];
    gated: readonly string[];
    /** The members of each detail object, any of which a plan can leave out. */
    details: Readonly<Record<string, readonly string[]>>;
    /** What was never checked, as the note names it, and several of them. */
    subject: string;
    many: string;
    /** What a model must not conclude from an absent member. */
    misreading: string;
}

const KINDS: Record<LookupKind, KindMembers> = {
    ip: {
        members: LOOKUP_MEMBERS,
        gated: LOOKUP_GATED_MEMBERS,
        details: LOOKUP_DETAIL_MEMBERS,
        subject: 'the address',
        many: 'addresses',
        misreading: 'that the address is not a VPN, a proxy, hosting or a CDN, or that a detail of its '
            + 'location, network or abuse contact is unknown',
    },
    asn: {
        members: ASN_LOOKUP_MEMBERS,
        gated: ASN_LOOKUP_GATED_MEMBERS,
        details: {},
        subject: 'the AS',
        many: 'ASNs',
        misreading: 'that the AS announces nothing or has no Whois record',
    },
    domain: {
        members: DOMAIN_LOOKUP_MEMBERS,
        gated: DOMAIN_LOOKUP_GATED_MEMBERS,
        details: {},
        subject: 'the domain',
        many: 'domains',
        misreading: 'that the domain is not a disposable email domain or has no DNS records or IP ranges',
    },
};

// Where a caller learns which plan answers a field, never a plan's name or figures.
const PRICING_URL = 'https://internetdata.io/pricing';

const NOTE_FULL = 'This plan covers every dataset the API serves, so every field was checked. A '
    + 'false flag here is a real negative result.';

const NOTE_BOGON = 'This is a private, reserved or otherwise non-routable address. It was answered '
    + 'locally without calling the API, so every flag is false by definition rather than by lookup, '
    + 'and it did not count against the organization\'s quota.';

const NOTE_UNKNOWN = 'No served answer was available to derive coverage from, so this batch says '
    + 'nothing about which datasets the plan covers.';

const NOTE_MIXED = 'The answers in this batch do not all carry the same fields. These lists are the '
    + 'narrowest answer\'s, with whatever another answer\'s own objects lack.';

/**
 * Derives coverage from the answer body alone.
 *
 * Deliberately no plan table: the members are read from the pinned spec and the
 * absent ones are whatever the API left out, so a field added to the API starts
 * appearing here as soon as `scripts/download-spec.sh` is re-run. The caller's
 * plan is never named, because the plan's identity is not the useful fact - what
 * it failed to check is.
 */
export function coverageOf(body: Record<string, unknown>, kind: LookupKind = 'ip'): Coverage {
    const { included, gated, details } = listsOf(body, KINDS[kind]);
    const notIncluded = [...gated, ...details];
    const bogon = kind === 'ip' && body['is_bogon'] === true;
    return {
        note: bogon ? NOTE_BOGON : noteFor(notIncluded, KINDS[kind]),
        included: included,
        not_included: notIncluded,
    };
}

/**
 * One coverage for a whole batch, taken from its narrowest served answer.
 *
 * A bogon is answered locally in the widest shape, so reading coverage off one
 * would report every dataset as covered whatever the plan actually buys. Errors
 * carry no shape at all. With neither available there is nothing honest to say,
 * which is what `NOTE_UNKNOWN` says. Should the served answers differ, reading the
 * widest one would call every field checked, so the narrowest one speaks for the
 * batch and `NOTE_MIXED` says the answers differ. What a detail object lacks is
 * joined across the batch instead: only a VPN's answer can lack `vpn.confidence`,
 * so there two answers of one plan differ.
 *
 * `failed` counts the entries answered with an error. The note opens with it, or
 * "every field was checked" would stand for entries that never were.
 */
export function batchCoverage(
    bodies: Record<string, unknown>[], kind: LookupKind = 'ip', failed = 0,
): Coverage {
    const coverage = servedCoverage(bodies, kind);
    if (failed === 0) {
        return coverage;
    }
    const unanswered = `No answer for ${failed} of the ${bodies.length + failed} ${KINDS[kind].many} in this batch. `
        + 'Nothing was checked for them, and what follows is about the others.';
    return { ...coverage, note: `${unanswered} ${coverage.note}` };
}

function servedCoverage(bodies: Record<string, unknown>[], kind: LookupKind): Coverage {
    const answered = bodies.filter((b) => b['is_bogon'] !== true)
        .map((b) => ({ body: b, lists: listsOf(b, KINDS[kind]) }));
    if (answered.length === 0) {
        return { note: NOTE_UNKNOWN, included: [], not_included: [] };
    }
    const { included, gated } = answered.map((a) => a.lists)
        .reduce((a, b) => (b.gated.length > a.gated.length ? b : a));
    // An object the narrowest answer lacks whole is named whole already.
    const details = [...new Set(answered.flatMap((a) => a.lists.details))]
        .filter((d) => !gated.includes(d.split('.')[0]));
    const notIncluded = [...gated, ...details];
    const note = noteFor(notIncluded, KINDS[kind]);
    const alike = answered.every((a) => a.lists.gated.length === gated.length
        && !details.some((d) => served(a.body, d)));
    return { note: alike ? note : `${NOTE_MIXED} ${note}`, included: included, not_included: notIncluded };
}

interface Lists {
    included: string[];
    /** The gated members the answer lacks. */
    gated: string[];
    /** What its populated detail objects lack, by path. */
    details: string[];
}

function listsOf(body: Record<string, unknown>, { members, gated, details }: KindMembers): Lists {
    return {
        included: members.filter((m) => served(body, m)),
        gated: gated.filter((m) => !served(body, m)),
        details: Object.entries(details).flatMap(([outer, inner]) => {
            return populated(body[outer]) ? inner.map((m) => `${outer}.${m}`).filter((m) => !served(body, m)) : [];
        }),
    };
}

/** Whether a detail object says anything: `{}` is its answer under a false flag, on every plan. */
function populated(detail: unknown): boolean {
    return detail !== null && typeof detail === 'object' && Object.keys(detail).length > 0;
}

function noteFor(notIncluded: string[], { subject, misreading }: KindMembers): string {
    if (notIncluded.length === 0) {
        return NOTE_FULL;
    }
    return 'The fields in not_included were not returned, because this API key\'s plan does not include '
        + `them; a higher paid plan does (${PRICING_URL}). Their absence is not a negative result: `
        + `${subject} was never checked against those datasets. Do not state or imply, on the basis of a `
        + `field missing from this result, ${misreading}.`;
}

/** Whether an answer carries a member, `location.city` naming one inside `location`. */
function served(body: Record<string, unknown>, member: string): boolean {
    const [outer, inner] = member.split('.');
    if (!Object.hasOwn(body, outer)) {
        return false;
    }
    const value = body[outer];
    return inner === undefined
        || (value !== null && typeof value === 'object' && Object.hasOwn(value, inner));
}

export const COVERAGE_SCHEMA = {
    type: 'object',
    description: 'Which datasets this result covered. Read `note` before interpreting any absent field.',
    properties: {
        included: { type: 'array', items: { type: 'string' } },
        not_included: { type: 'array', items: { type: 'string' } },
        note: { type: 'string' },
    },
    required: ['included', 'not_included', 'note'],
} as const;
