---
name: review-traffic
description: Screen a batch of signups, logins, orders, reviews or log lines for anonymized or automated traffic with InternetData, keeping each result next to the record it came from. Use when someone shares an export, a CSV, a table or a log file and asks which entries came from VPNs, proxies, Tor, hosting or bots, which countries or networks they came from, or asks for help spotting fraud, abuse or account sharing by network.
---

# Review traffic with InternetData

1. If the records are in a file that the app can attach to a call, and a `check_file` tool is offered, hand it the file and go to step 4. With a key on the free plan it checks only the 10 addresses that appear most, though the whole file is sent, so read `my_entitlement` and say that first. It finds the addresses itself, keeps each row's own fields beside the answer, and gives the file back with our columns added. If the file has several columns of addresses, pass `ip_column` with the client's, not a server's or a proxy hop's. An app that can't attach a file would have to copy every line into `text`, so do that only with a short file that the person wants back with the answers in it.
2. Otherwise, find the IP address in each record, and keep whatever identifies the record (user, email, order ID, timestamp) beside it. If a record has more than one address, use the client address, not a server or proxy hop. If the records carry the client's user agent (a `User-Agent` column, or the quoted agent in an access log line), keep it beside the address too.
3. Look up every distinct address with a single `lookup_ips` call. Before more than 50 of them, read `my_entitlement`: if there are more than what's left of the quota, tell the person both numbers and ask. Lookups past the quota are billed, up to `hard_limit` where there is one, and none is answered past that; a null `hard_limit` means they never stop. With more than 250, pass `detail: "rows"`, or some records have no row to join. If you kept user agents, pass them as `user_agents`, one per address, keyed as in `ips`; where one address sent several, pass the one that claims to be a bot. A batch needs a key on a paid plan: on any other key, a list of more than 10 addresses comes back refused, so say a review that size needs a paid plan and offer to check the 10 records the person cares about most.
4. Before you conclude anything, see what wasn't checked, and say so:
   - A field in `coverage.not_included` isn't in the key's plan, so nobody checked that category. Never report a record as clean on it.
   - `unanswered` counts what got no answer, and `errors` says why, naming the first 10 for each reason. Report those records as unchecked. Unless `left_out` says otherwise, they're the ones with no row. Where the reason is `quota_exceeded`, the organization's quota is used, and `my_entitlement` says when it resets.
   - `check_file` refuses a file that needs more lookups than the quota has left, and says what can be done. Tell the person all of it, since the rest can be billed. Call it again with `allow_past_quota: true` only where the refusal offers that and they've said yes.
   - The rows stop at 250 for `lookup_ips` and at 100 for `check_file`, flagged ones first, and `left_out` says how many more there are. For a file, all of them are in the CSV that came back.
5. Join the rows back onto the records, and say which column the address came from (`file.ip_column`, for a file). A row's `kinds` are the full answer's flags without `is_`, and the first is the one it's counted under:
   - `resproxy`, `mobproxy`: residential or mobile proxy. The address looks like a home or phone connection but is resold, which is the strongest signal of the set.
   - `vpn`, `tor`: a VPN or a Tor node. Deliberate anonymization, common among ordinary privacy-minded users too.
   - `dcproxy`, `hosting`: a datacenter proxy or a hosting range. Usually automation, scripts or servers rather than a person at a device.
   - `ispproxy`: an ISP proxy, a proxy server in a datacenter, on address space an internet service provider registers or announces. Count it as a category of its own, and weigh it more softly than a datacenter proxy.
   - `pubproxy`: a public proxy, one anyone can use for free, so read it like a datacenter proxy.
   - `relay`: a privacy relay such as iCloud Private Relay: ordinary people with a privacy setting on. Weigh it lightly.
   - `cdn`: a CDN range. Usually a service fetching on someone's behalf.
   - `bot`: an automated client uses the address, such as a search engine's or an AI company's crawler, a monitor or a scanner. A signup or order from one is most likely automation rather than a person. Its `provider` is who runs it, but a name with `(spoofed)`, `(declared)` or `(undeclared)` after it is only what it claimed, and `spoofed` or `undeclared` is the one to flag.

   `also` holds what flags nothing by itself:
   - `bogon`: a private or reserved address. That's an internal machine and no visitor, so never call it clean.
   - `carrier`, `satellite`: a mobile carrier's or a satellite operator's space. Many people share one address there, so several accounts behind one such address is expected, not a pattern. Neither is anonymization.
   - `place`, on a paid plan: the address's network serves a place, such as an airport, a hotel or a campus. Many travelers or students share one address there, so several accounts behind it is expected, not a pattern. It is no anonymization.
   - `ssh`, `smtp`, `web`, `dns_resolver`: an SSH, mail or web server, or an open DNS resolver, answered on the address. A person's own connection rarely runs one, so read it with `hosting`: a server, not a person at a device.
   - `anycast`: the address is announced from many places at once, as a public DNS resolver's or a CDN's edge is. A person's own connection is not.
   - `bittorrent`: a BitTorrent client was seen on the address in the last 90 days. Common on home connections; on a hosting range, a seedbox or a server.

   Where user agents were checked, which takes a paid plan, a row has an `agent` cell: the verdict, then what the agent claims to be. `verified` is that crawler for real; `spoofed` is a client forging the agent of a bot whose operator vouches for other addresses, the one to flag; `unverifiable` is a bot no published list can confirm; `not_bot` is a browser, an app or a script. An empty cell means the agent was not checked, which is no verdict either way.

   A row also carries the country and the network, by AS number and name. Neither is a verdict, but both group the records: a country that doesn't match the account's, or one network behind many accounts.
6. The rest of what stands behind a kind isn't in a row. For the few flagged addresses where it matters, call `lookup_ips` again with those alone and `detail: "full"`:
   - `bot.provider_name` says whose client it is, or whose it claimed to be where it isn't verified, and `bot.identity` how far to trust it: `verified` (the operator vouches for the address), `declared` (it names itself a bot), `spoofed` (it claimed a bot whose operator vouches for other addresses) or `undeclared` (it hides as a browser). `spoofed` or `undeclared` is the one to flag.
   - `ispproxy.confidence` says how far to trust the match: `high` when the address is surely an ISP proxy, `medium` when it likely is, and `low` where we're less sure than that.
   - `carrier.name`, `satellite.provider_name` and `place` name the operator or the place, and `bittorrent.indexer` true means a DHT indexer rather than people.
   - `hostname` is the reverse DNS name, and on a paid plan `company` says who uses the address. One company behind many accounts is worth saying.
7. Report a count of records per category, made after the join, a record under every kind it has: `lookup_ips` counts an address once however many records share it. For a file, `counts_overlapping` is that count, or `counts` where it's absent. Where a category's count takes in privacy relays, whose rows have `relay` beside the kind, say how many: those are ordinary people with a privacy setting on. Then a table of the flagged records with the identifying fields, the address, the category, the provider where known, the agent's verdict where one was checked, and the country and network. Then call out patterns that only show up across records: one address, range, network or provider behind many accounts, and bursts in time. `shared` names what several of the flagged ones have in common.
8. Offer the full joined table as CSV if the person wants to act on it, or point to the file `check_file` returned.

Keep the conclusions to what the data shows. A flag says the network is anonymized, not that the person is acting in bad faith, so present the evidence and let the person asking make the call unless they ask you to recommend one.
