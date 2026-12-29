---
name: check-ips
description: "Look up IP addresses with InternetData: where each one is, whose network it's on and who uses it, its abuse contact and reverse DNS name, whether it's a VPN, a residential, datacenter, ISP, mobile or public proxy, a Tor node, a privacy relay, a hosting provider or a CDN, whether a crawler or other bot uses it, and whose, whether it's anycast or a mobile carrier's or satellite operator's space, whether its network serves a place such as an airport, a hotel or a campus, and which services answer on it. Use when someone gives you one or more IP addresses, or text that contains them, and asks where they are, who owns or operates them, whether they're anonymized or risky, or where to report abuse from them."
---

# Look up IP addresses with InternetData

1. Collect every IPv4 and IPv6 address in what you were given and drop duplicates. If there are none, ask for them. If you were given a file and a `check_file` tool is offered, hand it the file instead of retyping what's in it.
2. For one address call `lookup_ip`. For more than one, call `lookup_ips` once with the whole list: it batches long lists itself, so never split it or loop over `lookup_ip`. If what you were given pairs an address with the user agent its client sent, as a log line does, pass it: `user_agent` on `lookup_ip`, or `user_agents` keyed by address on `lookup_ips`. A batch needs a key on a paid plan. On any other key, a list of up to 10 is still answered, one address at a time, and a longer one comes back refused on every address: say a list that long needs a paid plan, and offer to look up the 10 the person cares about most.
3. Read `coverage` before you conclude anything. A field listed in `coverage.not_included` was not returned because of the plan behind the API key, which is not the same as "no". Say "not covered by this key's plan" for it, never "not a VPN". If the person needs those fields, `my_entitlement` shows the plan and what it has used.
4. A private or reserved address comes back with `is_bogon: true`. Report it as an internal address, not as a clean one.
5. `lookup_ips` answers short: the totals, a count for each kind, what the flagged addresses share, and a row for each one, flagged first. A row's `kinds` are the full answer's flags without `is_`, the most telling first. When you need more about a few of them, such as when a VPN was last seen there or the abuse contact, call it again with those and `detail: "full"`.
6. Report what came back:
   - One address: where it is, the network and the company behind it, then each positive classification with its provider name when the result has one, then the abuse contact if the person asked who to report to.
   - For `is_bot`, name the operator from `bot.provider_name` and say whether `bot.verified`: a verified crawler is its operator's own, while for any other it's only the operator the bot claimed to be, and a `spoofed` or `undeclared` one is worth saying plainly.
   - Where you passed a user agent, say what `user_agent.agent` claims and its `verdict`: `verified` is that crawler for real, `spoofed` a client forging its agent. A result without `user_agent` did not check the agent: on a plan without it, say so rather than calling the agent genuine.
   - Several: a table of address, country, network or company, what it is (VPN, residential proxy, Tor, hosting and so on, or nothing found), provider, and notes, with flagged addresses first, then one line counting each category.
   - Quote raw JSON only when asked.
7. `errors` says why any address went unanswered: say how many, and why, and keep the rest. If a call is refused with `unauthorized`, the connection needs signing in again. If it is refused with `quota_exceeded`, the organization's quota is spent until it resets: check `my_entitlement` and say when it resets.

A positive answer describes the network the address belongs to, not the intent of the person using it. Leave judgement about what to do with a flagged user to the person asking, unless they ask for it; the `review-traffic` skill covers that case.
