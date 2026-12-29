# [<img src="https://s3.internetdata.io/internetdata-public/brand/mark.svg" alt="InternetData" height="28"/>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=mcp) InternetData MCP Server

[![npm](https://img.shields.io/npm/v/internetdata-mcp.svg)](https://www.npmjs.com/package/internetdata-mcp)
[![license](https://img.shields.io/npm/l/internetdata-mcp.svg)](LICENSE)

The official [Model Context Protocol](https://modelcontextprotocol.io) server for the [InternetData](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=mcp) API.

It gives an AI agent nine read-only tools. Four look up an IP address, an AS or a domain in every database we publish: where an address is and who uses it, whether it is a VPN, a residential, datacenter, ISP, mobile or public proxy, a Tor node, a privacy relay, a hosting provider or a CDN, anycast, carrier, satellite or reserved space; whether its network serves a place, such as an airport, a hotel or a campus, and which; whether a crawler or other bot uses it, and whose; and whether an SSH, mail, web, open DNS resolver or BitTorrent service answered on it. The rest cover your key's plan, the database catalog and your organization's license for each, what a database holds, its digests and your download history.

## Getting Started

We host it at `https://mcp.internetdata.io/mcp`, and you sign in to it with your InternetData account. It also runs on your own machine from npm. Databases are licensed by contract. The Open ones, `tor_ip_v1` among them, are licensed to every organization from the start and are free under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). For the rest, see the [API documentation](https://docs.internetdata.io/api?utm_source=readme&utm_medium=referral&utm_campaign=mcp), or [request an evaluation](https://internetdata.io/contact?purpose=evaluation&subject=Evaluation+license&utm_source=readme&utm_medium=referral&utm_campaign=mcp) if your organization doesn't have a license yet.

### In Claude

In claude.ai, the desktop app or Cowork, add InternetData from [Claude's connectors directory](https://claude.ai/directory/internetdata), or add `https://mcp.internetdata.io/mcp` yourself as a custom connector and choose **Use Claude's published identity** when asked. In Claude Code, install our plugin, which adds the server with skills:

```console
/plugin marketplace add internetdata/claude-plugin
/plugin install internetdata@internetdata
```

Either way you sign in with your InternetData account, and Claude never sees your API key. The steps, the skills and how to disconnect: [docs.internetdata.io/integrations/claude](https://docs.internetdata.io/integrations/claude?utm_source=readme&utm_medium=referral&utm_campaign=mcp).

### In ChatGPT and Codex

InternetData is in the plugin directory ChatGPT and Codex share: [add it from its listing](https://chatgpt.com/plugins/plugin_asdk_app_6acf4061581c8191a113796b35d99bae). Codex also installs our plugin from the command line, which adds the server with skills:

```console
codex plugin marketplace add internetdata/openai-plugin
codex plugin add internetdata@internetdata
codex mcp login internetdata
```

Either way you sign in with your InternetData account, and neither sees your API key. The steps: [docs.internetdata.io/integrations/chatgpt](https://docs.internetdata.io/integrations/chatgpt?utm_source=readme&utm_medium=referral&utm_campaign=mcp) and [docs.internetdata.io/integrations/codex](https://docs.internetdata.io/integrations/codex?utm_source=readme&utm_medium=referral&utm_campaign=mcp). On the OpenAI API, the Responses API's `mcp` tool takes the server as its `server_url` and your key as its `authorization`.

### In Gemini CLI

Install our extension, which runs the npm package below on your machine:

```console
gemini extensions install https://github.com/internetdata/mcp
```

It asks for your API key and keeps it in your system keychain. A free key from the [console](https://app.internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=mcp) answers the lookups, and the database tools need a key carrying the `db.download` scope.

### In any other MCP client

Point it at `https://mcp.internetdata.io/mcp`. A client that supports MCP authorization signs in the same way. One that doesn't can send a key instead, as `Authorization: Bearer your-key`.

### On your own machine

**Start with a free API key**, no card needed: create one in the [console](https://app.internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=mcp) and put it in your MCP client's config:

```json
{
  "mcpServers": {
    "internetdata": {
      "command": "npx",
      "args": ["-y", "internetdata-mcp"],
      "env": { "INTERNETDATA_API_KEY": "your-key" }
    }
  }
}
```

Requires Node.js 22 or newer.

A free key answers the basics on its organization's quota: an address's country-level location, the network that announces it, its reverse DNS name, and whether it is Tor, a relay or anycast; an AS's registration; and whether a domain is registered and which DNS record types it has. Past the quota, a lookup is refused with `quota_exceeded` until the quota resets. A paid plan, at the volume you need, answers more, and the plan decides which of these: the company that uses an address and its abuse contact, VPN, proxy, hosting and CDN detection with the detail behind each flag, whether a bot uses an address and whose, carrier and satellite space, which services answer on an address, the place its network serves, city-level location, Whois and RWHOIS and the domains an address hosts, the kind of network an AS runs, its prefixes, RPKI status, neighbors and hosted domains, and a domain's records, the network announcing each of its addresses, the domains sharing its first IPv4 address or naming it as their nameserver or mail server, the company behind it, IP ranges, whether it is disposable, its home page and the domains redirecting or linking to it. Which plan answers which field is on the [pricing page](https://internetdata.io/pricing?utm_source=readme&utm_medium=referral&utm_campaign=mcp). The database tools need a key carrying the `db.download` scope.

`INTERNETDATA_BASE_URL` overrides the endpoint if you need to point somewhere else.

## Tools

| Tool | What it answers |
|---|---|
| `lookup_ip` | What every database says about one address. Pass the `User-Agent` a client at that address sent as `user_agent`, and the answer's `user_agent` says whether the address bears it out, which tells a real crawler from one forging its agent. An answer without it did not check the agent. |
| `lookup_ips` | The same for a whole list of addresses in one call, keyed by address. A long list is batched for you. `user_agents` takes one `User-Agent` per address, keyed as in `ips`, and checks each as `lookup_ip` does. Needs a key on a paid plan; with a key on the free plan, a list of up to 10 addresses is looked up one address at a time instead. |
| `lookup_asn` | What we know about one AS, by its number: its registration, its prefixes, RPKI status and Whois record, its rank and Tier 1 flag, its upstreams, peers and downstreams, and the domains it hosts. |
| `lookup_domain` | What we know about one domain: whether it is registered, which DNS record types it has, the records themselves, the network announcing each address, the other domains on its first IPv4 address, the domains naming it as their nameserver or mail server, the company behind it, its organization's IP ranges, whether it is disposable, what its home page says and links to, and the domains redirecting or linking to it. |
| `my_entitlement` | What this key is entitled to and what it has spent: plan, field tier, requests so far, quota, and when it resets. |
| `list_databases` | Every database we publish, with its `standing` for your organization (`licensed`, `expired` or `unlicensed`) and the type and term of any license. |
| `database_metadata` | A database's columns, sample rows, row count, build date and file sizes. |
| `database_checksum` | The published digests for one database file. |
| `list_downloads` | Your organization's recent download attempts, refusals included. |

Every tool is read-only. Answers come from our databases' latest builds: no lookup sends a DNS query, or opens a connection to the address or the domain.

**There is deliberately no `my_ip` tool, although every client library has one.** Over a hosted transport the address our edge observes belongs to whatever proxied the call - Claude's infrastructure, not the person asking - so the tool would answer confidently and wrongly for the only reading anyone would put on it. `my_entitlement` has no such problem and is the same answer from any transport, because it describes the credential rather than the connection.

Usage counts against your organization's quota, from `window_start` to `window_end`: the same number a lookup is gated on. `hard_limit` is where answers stop (on the free plan, the quota), and a null one means they never do, the normal state of a paid plan with no overage cap; it is not a limit of zero.

## Reading a result

Each lookup comes back with a `coverage` block, ahead of the answer so that an assistant that cuts a long one still reads it:

```json
{
  "coverage": {
    "note": "The fields in not_included were not returned, because this API key's plan does not include them; a higher paid plan does (https://internetdata.io/pricing). ...",
    "included": ["ip", "is_bogon", "is_tor", "is_relay", "tor", "relay", "location", "asn", "..."],
    "not_included": ["is_vpn", "is_hosting", "vpn", "whois", "location.city", "..."]
  },
  "result": { "ip": "146.70.116.130", "is_bogon": false, "is_tor": false, "location": { "country": "AT", "...": "..." }, "...": "..." }
}
```

This matters more here than in a normal client library. A field missing from a result means your plan doesn't include it, never "we checked and found nothing" - and a model reading the result on its own will otherwise treat the absence as a negative answer. `coverage` states the difference explicitly so it can't. A paid field inside an object every plan gets, such as `location.city`, is named by its path.

Once your organization has used its quota, or a paid plan its overage cap, the API refuses a lookup, and the tool returns that as an error, `quota_exceeded`, with no answer in it and `retryable` false, so your assistant tells you rather than trying again. In `lookup_ips`, each refused address's entry is that error, and the rest of the list is answered as usual. An answer whose `cap_reached` read true would be returned as the same error, carrying its basics as `result`; the API sends none today.

## Two spellings of a database ID

`list_databases` answers a `base` ID and a `versions` array:

```json
{
  "base": "vpn_ip",
  "standing": "licensed",
  "open": false,
  "versions": [{ "id": "vpn_ip_v1", "version": 1, "formats": ["csvgz", "mmdb"] }]
}
```

The `base` is what a **license** names. `versions[].id` is what a **download** names, and it is the one `database_metadata` and `database_checksum` accept. The tools say so in their own descriptions, so an agent generally gets this right on its own; it is worth knowing when you read a transcript where one was refused.

## There is no download tool, deliberately

The published builds run to several GB, which is not something an agent should pull into a conversation. `database_metadata` is how you find out what a transfer would cost, and the [client libraries](https://github.com/internetdata) or the API are how you actually move the bytes.

## Reading the download history

`list_downloads` is a bounded window - at most 200 attempts, newest first - and it lists refusals alongside successes, because a denial and its `http_status` are what answer *"it stopped working"*. A database missing from the answer means it is not in that window, never that it was never fetched.

## Other Libraries

There are official InternetData client libraries available for many languages including PHP, Python, Go, Java, and Ruby. See our GitHub at https://github.com/internetdata for more.

## About InternetData

Geolocation, anonymity, ownership, network, service and domain data for any IP address, AS or domain, by API or as databases you download.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.internetdata.io/internetdata-public/brand/logo-dark.svg"><img src="https://s3.internetdata.io/internetdata-public/brand/logo.svg" alt="InternetData" height="40"/></picture>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=mcp)

## License

This project is licensed under the [MIT License](LICENSE).
