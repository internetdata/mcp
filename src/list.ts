// A list of addresses as a model can read it: totals, what the flagged ones share, and a short row each.
// A whole answer runs to 3,000 characters an address, and an assistant stops reading a result at 50,000
// (Claude Code) or about 150,000 (claude.ai), so a list answered whole is one the model never sees.

/**
 * What an address can be, the most telling first: its first one here is the kind it is counted under. A
 * relay comes before the rest, since most relay addresses are flagged as hosting too and some as a proxy.
 * Each is the API's flag without its `is_`.
 */
export const KINDS = [
    'tor', 'relay', 'vpn', 'resproxy', 'mobproxy', 'ispproxy', 'dcproxy', 'pubproxy', 'bot', 'hosting', 'cdn',
] as const;

/** What else the API can say of an address. None of it flags one. */
export const TRAITS = [
    'bogon', 'anycast', 'carrier', 'satellite', 'place', 'ssh', 'smtp', 'web', 'dns_resolver', 'bittorrent',
] as const;

/** The most rows a short answer lists. The totals always count the whole list. */
export const LIST_ROWS_SHOWN = 250;

/** How many of each thing the flagged addresses share an answer names. */
const SHARED_NAMED = 5;

/** How many of the addresses one error stopped an answer names, and how many errors it tells apart. */
const FAILED_NAMED = 10;
const REASONS_NAMED = 10;

export type Cell = string | number | boolean | null;

/** One address as a short answer says it. */
export interface ListRow {
    ip: string;
    /** ISO 3166-1 alpha-2; '' where unknown. */
    country: string;
    asn: number | null;
    network: string;
    /** Every kind it is, the leading one first. */
    kinds: string[];
    /** Whose the leading kind is, where the answer says, with any doubt behind the name: `Google (spoofed)`. */
    provider: string;
    also: string[];
    /** What its `User-Agent` was judged, `spoofed Googlebot`; '' where none was checked. */
    agent: string;
}

/** One record of a list: its address's row, behind whatever cells of the caller's own lead it. */
export interface ListRecord {
    row: ListRow;
    lead?: Cell[];
}

export interface FailedAddress {
    address: string;
    kind: string;
    message: string;
}

/** An address's row, read off the answer the API served for it. */
export function rowOf(address: string, body: Record<string, unknown>): ListRow {
    const kinds = KINDS.filter((k) => body[`is_${k}`] === true);
    const asn = objectAt(body, 'asn');
    const agent = objectAt(body, 'user_agent');
    return {
        ip: address,
        country: textAt(objectAt(body, 'location'), 'country'),
        asn: typeof asn['asn'] === 'number' && asn['asn'] > 0 ? asn['asn'] : null,
        network: textAt(asn, 'name'),
        kinds: kinds,
        provider: kinds.length === 0 ? '' : providerOf(body, kinds[0]),
        also: TRAITS.filter((t) => body[`is_${t}`] === true),
        agent: `${textAt(agent, 'verdict')} ${textAt(agent, 'agent')}`.trim(),
    };
}

// A row never gives a name alone that the API is not sure of: `Google (spoofed)`, `Oxylabs (likely)`.
function providerOf(body: Record<string, unknown>, kind: string): string {
    const detail = objectAt(body, kind);
    const name = textAt(detail, 'provider_name');
    const doubt = doubtOf(kind, detail);
    return name === '' || doubt === '' ? name : `${name} (${doubt})`;
}

function doubtOf(kind: string, detail: Record<string, unknown>): string {
    if (kind === 'bot') {
        // Until somebody vouches for the address, a bot's operator is the one it claimed.
        const identity = textAt(detail, 'identity');
        return identity === 'verified' ? '' : identity;
    }
    const confidence = textAt(detail, 'confidence');
    return kind === 'ispproxy' && confidence !== '' && confidence !== 'high' ? 'likely' : '';
}

/**
 * The short answer to a list. `leadColumns` names the cells each record's `lead` holds. The flagged records
 * come first, those that share a range beside each other, so a cut takes the least telling ones. `most` is how
 * many rows it lists; Infinity lists them all, and names every address that went unanswered too.
 */
export function shortList(
    records: ListRecord[], failed: FailedAddress[], opts: { leadColumns?: string[]; most?: number } = {},
): Record<string, unknown> {
    const rows = records.map((r) => r.row);
    const flagged = rows.filter(isFlagged);
    const ranges = countBy(flagged, (r) => rangeOf(r.ip));
    const agents = countBy(rows.filter((r) => r.agent !== ''), (r) => r.agent.split(' ')[0]);
    const most = opts.most ?? LIST_ROWS_SHOWN;

    const ordered = inReadingOrder(records, ranges);
    const shown = ordered.slice(0, most);
    const cut = ordered.slice(most);
    const cutFlagged = cut.filter((r) => isFlagged(r.row)).length;

    const withAgents = agents.size > 0;
    const columns = [
        ...(opts.leadColumns ?? []), 'ip', 'country', 'asn', 'network', 'kinds', 'provider', 'also',
        ...(withAgents ? ['agent'] : []),
    ];
    return {
        checked: rows.length,
        flagged: flagged.length,
        unanswered: failed.length,
        counts: countsOf(flagged.map((r) => r.kinds[0])),
        // Most VPN addresses are hosting too, so counted once each they'd hide nearly all the hosting there is.
        ...(flagged.some((r) => r.kinds.length > 1) && { counts_overlapping: countsOf(flagged.flatMap((r) => r.kinds)) }),
        ...(withAgents && { agents: Object.fromEntries(agents) }),
        shared: {
            ranges: mostShared(ranges),
            networks: mostShared(countBy(flagged, networkOf)),
            providers: sharedProviders(flagged),
            countries: mostShared(countBy(flagged, (r) => r.country)),
        },
        columns: columns,
        rows: shown.map((r) => [...(r.lead ?? []), ...cells(r.row, withAgents)]),
        ...(cut.length > 0 && { left_out: { flagged: cutFlagged, other: cut.length - cutFlagged } }),
        ...(failed.length > 0 && { errors: byMessage(failed, most === Infinity ? Infinity : FAILED_NAMED) }),
    };
}

/** What `shortList` answers, as the JSON Schema a client validates it with. */
export const SHORT_LIST_PROPERTIES = {
    checked: { type: 'integer', description: 'How many records were answered.' },
    flagged: { type: 'integer', description: 'How many of them are any of the kinds in `counts`.' },
    unanswered: { type: 'integer', description: 'How many came back as an error, so were never checked.' },
    counts: {
        type: 'object',
        description: 'Flagged records by their leading kind, adding up to `flagged`. A kind is the API\'s flag '
            + `without its \`is_\`: ${KINDS.map((k) => `\`${k}\``).join(', ')}.`,
        additionalProperties: { type: 'integer' },
    },
    counts_overlapping: {
        type: 'object',
        description: 'Flagged records under every kind they are, so one can be in several and these add up to more '
            + 'than `flagged`. Absent where each is one kind alone, as `counts` then says it all.',
        additionalProperties: { type: 'integer' },
    },
    agents: {
        type: 'object',
        description: 'Where agents were passed, how many each verdict was given to.',
        additionalProperties: { type: 'integer' },
    },
    shared: {
        type: 'object',
        description: 'What two or more flagged records have in common, the most first, each with how many. A range '
            + 'is a /24, or a /64 for IPv6.',
        properties: Object.fromEntries(['ranges', 'networks', 'providers', 'countries'].map((k) => [k, {
            type: 'array', items: { type: 'array', items: { type: ['string', 'integer'] } },
        }])),
        required: ['ranges', 'networks', 'providers', 'countries'],
    },
    columns: { type: 'array', items: { type: 'string' }, description: 'What each cell of a row is, in order.' },
    rows: {
        type: 'array',
        items: { type: 'array', items: { type: ['string', 'integer', 'boolean', 'null'] } },
        description: 'A record each, flagged ones first, those of one range together, and then any that forged a '
            + 'crawler\'s agent. `kinds` holds every kind '
            + 'found, the leading one first, joined by `+`, and is empty where nothing was. `also` holds what flags '
            + `nothing by itself: ${TRAITS.map((t) => `\`${t}\``).join(', ')}.`,
    },
    left_out: {
        type: 'object',
        description: 'Present only when the rows were cut: how many of each are counted above and not listed.',
        properties: { flagged: { type: 'integer' }, other: { type: 'integer' } },
        required: ['flagged', 'other'],
    },
    errors: {
        type: 'array',
        description: 'Why records went unanswered, one entry per reason, with the first few it stopped.',
        items: {
            type: 'object',
            properties: {
                kind: {
                    type: 'string',
                    description: 'How the client SDK classified the failure, such as `bad_request` for text that '
                        + 'is not an address.',
                },
                message: { type: 'string' },
                count: { type: 'integer' },
                first: {
                    type: 'array',
                    items: { type: 'string' },
                    description: `The first ${FAILED_NAMED} it stopped, or with \`detail: "rows"\` every one.`,
                },
            },
            required: ['kind', 'message', 'count', 'first'],
        },
    },
} as const;

/** What every short list answers, whatever it was a list of. */
export const SHORT_LIST_REQUIRED = ['checked', 'flagged', 'unanswered', 'counts'] as const;

export function isFlagged(row: ListRow): boolean {
    return row.kinds.length > 0;
}

/** The /24 an IPv4 address is in, or an IPv6 one's /64, which is what one connection is given. */
export function rangeOf(ip: string): string {
    const v4 = /^(\d+\.\d+\.\d+)\.\d+$/.exec(ip);
    if (v4 !== null) {
        return `${v4[1]}.0/24`;
    }
    // Two spellings of one address are one address, and a dual-stack server logs an IPv4 visitor as an IPv6 one.
    const plain = URL.canParse(`http://[${ip}]`) ? new URL(`http://[${ip}]`).hostname.slice(1, -1) : ip;
    const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(plain);
    if (mapped !== null) {
        const [high, low] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
        return `${high >> 8}.${high & 255}.${low >> 8}.0/24`;
    }
    const [head, tail] = plain.split('::');
    const left = head === '' ? [] : head.split(':');
    const right = tail === undefined || tail === '' ? [] : tail.split(':');
    const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
    const first = [...left, ...Array<string>(zeros).fill('0'), ...right].slice(0, 4);
    return `${first.join(':')}::/64`;
}

function inReadingOrder(records: ListRecord[], ranges: Map<string, number>): ListRecord[] {
    const flagged = records.filter((r) => isFlagged(r.row));
    const crowded = [...groupBy(flagged, (r) => rangeOf(r.row.ip))]
        .filter(([range]) => (ranges.get(range) ?? 0) > 1)
        .sort(([, a], [, b]) => b.length - a.length);
    const crowds = new Set(crowded.map(([range]) => range));
    const rest = records.filter((r) => !isFlagged(r.row));
    const forged = (r: ListRecord): boolean => r.row.agent.startsWith('spoofed');
    return [
        ...crowded.flatMap(([, rs]) => rs),
        ...flagged.filter((r) => !crowds.has(rangeOf(r.row.ip))),
        // No kind flags a client that forges a crawler's agent, and it is what the agents were passed to find.
        ...rest.filter(forged),
        ...rest.filter((r) => !forged(r)),
    ];
}

function cells(row: ListRow, withAgent: boolean): Cell[] {
    return [
        row.ip, row.country, row.asn, row.network, row.kinds.join('+'), row.provider, row.also.join('+'),
        ...(withAgent ? [row.agent] : []),
    ];
}

function countsOf(kinds: string[]): Record<string, number> {
    const counted = new Map<string, number>();
    for (const kind of kinds) {
        counted.set(kind, (counted.get(kind) ?? 0) + 1);
    }
    return Object.fromEntries([...counted].sort(([, a], [, b]) => b - a));
}

function networkOf(row: ListRow): string {
    return row.asn === null ? '' : `AS${row.asn} ${row.network}`.trim();
}

function countBy(rows: ListRow[], keyOf: (row: ListRow) => string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const row of rows) {
        const key = keyOf(row);
        if (key !== '') {
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    return counts;
}

function mostShared(counts: Map<string, number>): [string, number][] {
    return [...counts].filter(([, n]) => n > 1).sort(([, a], [, b]) => b - a).slice(0, SHARED_NAMED);
}

// An operator sure of at one address and likely at the next is one operator, and split in two it may look like none.
function sharedProviders(flagged: ListRow[]): [string, number][] {
    const named = new Set(flagged.map((r) => r.provider));
    return mostShared(countBy(flagged, (r) => {
        const plain = r.provider.replace(/ \(likely\)$/, '');
        return named.has(plain) ? plain : r.provider;
    }));
}

// One reason often stops the whole list (a batch the plan has not got, a spent quota), and spelled out per
// address it would run to megabytes. Some name the address they stopped, so they are told apart without it.
function byMessage(failed: FailedAddress[], named: number): Record<string, unknown>[] {
    const messageOf = (f: FailedAddress): string =>
        (f.address.length > 2 ? f.message.replaceAll(f.address, 'the address') : f.message);
    const reasons = [...groupBy(failed, (f) => `${f.kind}\n${messageOf(f)}`).values()]
        .sort((a, b) => b.length - a.length);
    const kept = reasons.length > REASONS_NAMED ? reasons.slice(0, REASONS_NAMED - 1) : reasons;
    const others = reasons.slice(kept.length).flat();
    const listed = (fs: FailedAddress[], message: string): Record<string, unknown> => ({
        kind: fs[0].kind,
        message: message,
        count: fs.length,
        first: fs.slice(0, named).map((f) => f.address),
    });
    return [
        ...kept.map((fs) => listed(fs, messageOf(fs[0]))),
        ...(others.length > 0 ? [listed(others, `${reasons.length - kept.length} other reasons`)] : []),
    ];
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const key = keyOf(item);
        const group = groups.get(key);
        if (group === undefined) {
            groups.set(key, [item]);
        } else {
            group.push(item);
        }
    }
    return groups;
}

function objectAt(body: Record<string, unknown>, member: string): Record<string, unknown> {
    const value = body[member];
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};
}

function textAt(body: Record<string, unknown>, member: string): string {
    const value = body[member];
    return typeof value === 'string' ? value : '';
}
