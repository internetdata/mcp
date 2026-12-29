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
    + 'The database tools describe the downloadable databases and what the organization licenses; no tool '
    + 'downloads one.';
