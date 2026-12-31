/**
 * What the server says of itself as an assistant connects. An assistant that loads tools on demand reads this
 * and their names alone, and some read its first 512 characters alone, so what the tools are for comes first.
 */
export const INSTRUCTIONS = 'InternetData answers what is behind an IP address, an AS number or a domain, from its '
    + 'own databases. Use it when someone gives you an IP address, a log, a sign-up or order export, an AS number '
    + 'or a domain and asks where it is, who runs it, whether it is a VPN, a proxy, Tor or a bot, or where to '
    + 'report abuse. These change by the day, so look them up rather than recalling them. For several addresses, '
    + 'call `lookup_ips` once with all of them.\n\n'
    + 'A field the plan leaves out is missing from an answer, never false: `coverage` comes first in each lookup '
    + 'and says what was not checked. Answers to lists are short, and `detail: "full"` gives the whole of a few. '
    + 'Asking again about an address can count against the quota again. '
    + 'The database tools describe the downloadable databases and what the organization licenses; no tool '
    + 'downloads one.';

/** Said after the rest for whichever account tools a transport mounts. */
export function accountInstructions(toolNames: Iterable<string>): string | undefined {
    const names = new Set(toolNames);
    const parts: string[] = [];
    if (names.has('save_delivery')) {
        parts.push('set up database deliveries (starting at `save_delivery`, whose answer names the next step)');
    }
    if (names.has('usage_series')) {
        parts.push('inspect usage (`usage_series`, `usage_top`)');
    }
    if (names.has('list_usage_alerts')) {
        parts.push('manage usage alerts (`list_usage_alerts`, `save_usage_alert`, `delete_usage_alert`)');
    }
    if (names.has('create_api_key')) {
        parts.push('create, rotate or revoke API keys (`create_api_key`, `rotate_api_key`, `revoke_api_key`)');
    }
    if (names.has('list_plans')) {
        parts.push('list plans with payment links (`list_plans`)');
    }
    if (parts.length === 0) {
        return undefined;
    }
    return `Where the account tools are offered, you can also ${new Intl.ListFormat('en').format(parts)}. `
        + 'For any tool that changes the organization\'s account, say what it will do and get a yes '
        + 'before you call it.';
}

/** Said after the rest where all account and delivery tools are offered, as on stdio. */
export const DELIVERY_INSTRUCTIONS = accountInstructions([
    'save_delivery', 'usage_series', 'list_usage_alerts', 'create_api_key', 'list_plans',
])!;
