# Changelog

What each release changed for you, newest first. Each line is a commit's summary, linked to its full description and diff. Releases before 2.1.7 are described by their release commits.

## 5.4.2 - 2027-01-02

### Fixes

- Fix usage_series budget, narrow deliveries option, and guard rotated secret readback ([`5d720cb`](https://github.com/internetdata/mcp/commit/5d720cbfe3392c32c1e49ad6a98f0a835317ca3f))
- Skills: update screen-signups and clarify CC BY-SA 4.0 wording ([`44ab865`](https://github.com/internetdata/mcp/commit/44ab8657c82613f0f5b4b7870cf1f5a9ef42645f))

## 5.4.1 - 2027-01-01

### Fixes

- list_plans: say quotas without a billing period in tool description ([`79c8127`](https://github.com/internetdata/mcp/commit/79c812793175f8db698d08c64cb6001cbd69fbb8))
- Skills: update screen-signups with Route Handler, proxy and framework fixes ([`1e3e4a6`](https://github.com/internetdata/mcp/commit/1e3e4a699c821476796e3abc65964073424384de))

## 5.4.0 - 2026-12-31

### Features

- createTools: select account tool groups and scope server instructions ([`0932f6b`](https://github.com/internetdata/mcp/commit/0932f6b7652cd6d19717fd062ca9ea684865f409))

### Fixes

- Skills: fail-closed Next.js sign-up check and list caveats ([`dd80c80`](https://github.com/internetdata/mcp/commit/dd80c803542dd4d29bf6100d93667291638f9d93))

## 5.3.0 - 2026-12-31

### Features

- Usage, usage alerts, narrower API keys and plans: nine tools, by API key ([`377017a`](https://github.com/internetdata/mcp/commit/377017a09f14b576b186e0bc2351acc8a2b307b8))

### Fixes

- usage_series: bound large multi-series answers, and tighten screen-signups Next.js proxy ([`a94027d`](https://github.com/internetdata/mcp/commit/a94027db84c46f7ed705e9ef3a10ff1c70832abd))
- Skills and DNS wording: Next.js proxy matcher, CC BY-SA, DNS server, and list caveats ([`e81bef1`](https://github.com/internetdata/mcp/commit/e81bef196947c8dc10ddb0252c5b468fb089991f))
- Re-pin spec 2026.12.31 ([`c0dd170`](https://github.com/internetdata/mcp/commit/c0dd170798f1a8438dc19f200b904c4c40d95e88))

## 5.2.0 - 2026-12-30

### Features

- Set up database deliveries: seven tools, for a key that may manage them ([`b72d52c`](https://github.com/internetdata/mcp/commit/b72d52cc7596a09e6fc0ea074ff90958108672d4))

### Fixes

- Skills: count relays apart, and say that a null hard limit never stops answers ([`de2832f`](https://github.com/internetdata/mcp/commit/de2832f87cfde23ab8e0fcdbea92a931ccc1b134))
- Re-pin spec 2026.12.29.6 ([`b8118da`](https://github.com/internetdata/mcp/commit/b8118da2f86f2ac7b62d0ec1b59a32b0509ecdff))

## 5.1.0 - 2026-12-29

### Features

- A list also counts each address under every kind it is ([`52fcc0c`](https://github.com/internetdata/mcp/commit/52fcc0c21e3582fa14d6ffbdccfb1235121a233f))

### Fixes

- An ISP proxy's likely operator reads as likely, and counts as one with the sure ones ([`562ee92`](https://github.com/internetdata/mcp/commit/562ee92893f20a8a81db15d0c5a5cb214b998e82))

## 5.0.4 - 2026-12-29

### Fixes

- A list's row says when a bot only claimed its operator, and shorter lists mind the quota too ([`d70be1c`](https://github.com/internetdata/mcp/commit/d70be1c52a2590abf5be42a94b376c5738a63a32))
- lookup_asns, lookup_domains: name each one that went unanswered ([`4d28c42`](https://github.com/internetdata/mcp/commit/4d28c42ed23a5c294e54d60e2bbea41eddc46bb4))
- Skills: flag a bot that hides as a browser too, and say what Better Auth's check leaves out ([`2afbcff`](https://github.com/internetdata/mcp/commit/2afbcff7353122f3629a8e116af2b6ed875770f0))

## 5.0.3 - 2026-12-29

### Fixes

- Skills: ask before a list goes past the quota, and say what wasn't checked ([`b141612`](https://github.com/internetdata/mcp/commit/b14161216c8f88c56f02b69aee3f1c3fd13bff07))

## 5.0.2 - 2026-12-29

### Fixes

- lookup_asns, lookup_domains: the description says what they do, not what they cost ([`8f9884f`](https://github.com/internetdata/mcp/commit/8f9884fa6e5aec4e1f4901df0578770493439fdb))

## 5.0.1 - 2026-12-29

### Fixes

- review-traffic: say plainly that a low ISP proxy match is the least sure one ([`10bc5eb`](https://github.com/internetdata/mcp/commit/10bc5eb470852667f6870d9cc37b21bcd559d6f4))
- Re-pin spec 2026.12.29 ([`b7b3a48`](https://github.com/internetdata/mcp/commit/b7b3a48c11b68d841b85de21c1988e858a32abe1))

## 5.0.0 - 2026-12-29

### Breaking changes

- Answer a list short, and take up to 100 ASNs or domains in one call ([`6ff5134`](https://github.com/internetdata/mcp/commit/6ff5134e77426a14168a34f288a335a73d2db4fb))

### Features

- Serve the package's skills, and say what the server is for ([`788db8a`](https://github.com/internetdata/mcp/commit/788db8a07b496215a888c3d1d6286e385fc001a7))
- Give a row for every address when asked, and list a forged crawler before a clean address ([`ae8a78b`](https://github.com/internetdata/mcp/commit/ae8a78b0b6afa6dd7aaad74635169d8350b25b7e))

## 4.4.11 - 2026-12-29

### Fixes

- Write a lookup's coverage note first, where a cut answer keeps it ([`a25221b`](https://github.com/internetdata/mcp/commit/a25221b880a17289c234bfb26e0fe12b999d9849))

## 4.4.10 - 2026-12-29

### Fixes

- Require client SDK 3.10.1: refuse text that is no domain, and a base URL that would leak the key ([`2cb3585`](https://github.com/internetdata/mcp/commit/2cb3585a63db8eb01fa302a6ef6107998bc44680))

## 4.4.9 - 2026-12-28

### Fixes

- Re-pin spec 2026.12.27.2: whether a proxy's address or its block matched ([`d0a6879`](https://github.com/internetdata/mcp/commit/d0a687982f8b2b056092b49b35b7795621646ab2))

## 4.4.8 - 2026-12-27

### Fixes

- Coverage never names a deprecated field as one a plan leaves out ([`6c56a54`](https://github.com/internetdata/mcp/commit/6c56a541ea87da323d14b6382055f288cc419aa6))

## 4.4.7 - 2026-12-27

### Fixes

- Name `dataset_id` when a database tool refuses malformed text ([`bbe3037`](https://github.com/internetdata/mcp/commit/bbe30375978420634243288cc17bedb3798103d3))

## 4.4.6 - 2026-12-26

### Fixes

- Re-pin spec 2026.12.25: a place's region and how exact its point is ([`610c5c9`](https://github.com/internetdata/mcp/commit/610c5c9cb54d2c92704831007fc09afd33e0c6bc))
- Name the tools, not the client library's methods, in a lookup's error ([`25d090a`](https://github.com/internetdata/mcp/commit/25d090a06df3d8afdc7da55b31e671aaa5788a14))

## 4.4.5 - 2026-12-25

### Fixes

- Require client SDK 3.8.0: an octet with a leading zero is refused ([`f0d2746`](https://github.com/internetdata/mcp/commit/f0d27468d3176832f27cc1af09aefef425e47a4c))
- Re-pin spec 2026.12.24 ([`cb11959`](https://github.com/internetdata/mcp/commit/cb119596ed5e3547563bd839f1cf3e89a9000ede))

## 4.4.4 - 2026-12-24

### Fixes

- Coverage names what a plan leaves out of a detail object ([`d183ea4`](https://github.com/internetdata/mcp/commit/d183ea4ba0feeee831bdba0743b4072b5c8db20b))
- Require client SDK 3.7.0: a malformed ID or address is refused at once ([`36cf89a`](https://github.com/internetdata/mcp/commit/36cf89ad70611afc4d83d3ed5659cd862179dba9))

## 4.4.3 - 2026-12-23

### Fixes

- Require client SDK 3.6.2: a zoned private IPv6 address is answered locally ([`5e04be1`](https://github.com/internetdata/mcp/commit/5e04be1ac147421c3da6e627f1a8697d8ad8d2ff))
- Re-pin spec 2026.12.22.2: is_tor means any Tor node ([`d09fd07`](https://github.com/internetdata/mcp/commit/d09fd077aeb00ad461e2ed54d77d241ba85c2a11))

## 4.4.2 - 2026-12-22

### Fixes

- Re-pin spec 2026.12.22: a confidence says how sure we are ([`2230413`](https://github.com/internetdata/mcp/commit/223041398a426370ce73978279c9516f91657e42))

## 4.4.1 - 2026-12-20

### Fixes

- Re-pin spec 2026.12.19: other_origins declares int64 ([`d40d2de`](https://github.com/internetdata/mcp/commit/d40d2de32f636b25bee0ce28af69642a4d770997))

## 4.4.0 - 2026-12-16

### Features

- Re-pin spec 2026.12.16: is_place and place, on client SDK 3.6.0 ([`0d90713`](https://github.com/internetdata/mcp/commit/0d90713f5a3e38e1fee812e8725ff59f534022cb))

## 4.3.3 - 2026-12-15

### Fixes

- Name no plan: a field left out is on a higher paid plan ([`84d2808`](https://github.com/internetdata/mcp/commit/84d2808cef24b823e2e161e655261a46e855fde3))
- Re-pin spec 2026.12.15.2 and take client SDK 3.5.1 ([`787accb`](https://github.com/internetdata/mcp/commit/787accb4f22949baeb1bc6815a44763555fd2050))

## 4.3.2 - 2026-12-14

### Fixes

- Re-pin spec 2026.12.14: IspproxyDetail's medium confidence reworded ([`2c7605b`](https://github.com/internetdata/mcp/commit/2c7605bdf6306aeaabf564d69a28969c8c267032))

## 4.3.1 - 2026-12-13

### Fixes

- Re-pin spec 2026.12.12.2: the examples' paid domain and services answers ([`86e239d`](https://github.com/internetdata/mcp/commit/86e239d9c816c60af2d9a025f8badf5b3e88d665))

## 4.3.0 - 2026-12-11

### Features

- Re-pin spec 2026.12.10: ip_ranges.domains and a range's domain ([`fccc8ce`](https://github.com/internetdata/mcp/commit/fccc8ce64cf183434aa07ddbdc77b5424a541167))

## 4.2.1 - 2026-12-06

### Fixes

- Re-pin spec 2026.12.06: is_pubproxy's 90-day window ([`6cfde43`](https://github.com/internetdata/mcp/commit/6cfde43f437838bffc36cef8cba38f025739ec71))

## 4.2.0 - 2026-12-05

### Features

- Re-pin spec 2026.12.04's second build: is_ispproxy and ispproxy ([`17dedfd`](https://github.com/internetdata/mcp/commit/17dedfddea7969a88b94562f3614bbc6ec4cd4cb))

## 4.1.1 - 2026-12-04

### Fixes

- Words: a key answers on its organization's quota, and every example sends one ([`5bb92a0`](https://github.com/internetdata/mcp/commit/5bb92a0312377073ad0bfefeabe6b5bfe59ad648))
- Re-pin spec 2026.12.04: a spent quota is a 429, and cap_reached is false ([`5908042`](https://github.com/internetdata/mcp/commit/5908042c543c5b404832dd9c499dc632d9767314))

## 4.1.0 - 2026-12-03

### Features

- Re-pin spec 2026.12.02: reverse_ip, reverse_asn, reverse_ns, reverse_mx and a domain's company ([`7224ea5`](https://github.com/internetdata/mcp/commit/7224ea598a9c2180ae3d2b34902ab54413870851))

## 4.0.3 - 2026-11-30

### Fixes

- A capped lookup is quota_exceeded again on client SDK 3.1.0 ([`a7b8551`](https://github.com/internetdata/mcp/commit/a7b855197e30455f6efc9cc1ca09a520ffe81460))

## 4.0.2 - 2026-11-29

### Fixes

- my_entitlement: the free plan's usage is the UTC day's lookups answered with every field ([`bf54ecf`](https://github.com/internetdata/mcp/commit/bf54ecf4215247f5227800fd31b55238d680c42e))

## 4.0.1 - 2026-11-29

### Fixes

- lookup_ips: a capped address's entry is an error alone, as on the sibling server ([`b4718ae`](https://github.com/internetdata/mcp/commit/b4718ae8aa3db719ae222721434b12676ae53772))

## 4.0.0 - 2026-11-29

### Breaking changes

- A capped lookup is a tool error that carries the basics: once your organization's lookups with every field are used up, lookup_ip, lookup_asn and lookup_domain return quota_exceeded with those basics as `result`, and in lookup_ips that address's entry is the error, while the rest of the list is answered ([`aced15b`](https://github.com/internetdata/mcp/commit/aced15be9a62a43dc6f33170bd9b12b78a50450d))
- trial_expired leaves every answer: cap_reached alone says whether an answer to a key has every field ([`aced15b`](https://github.com/internetdata/mcp/commit/aced15be9a62a43dc6f33170bd9b12b78a50450d))
- Needs @internetdata/internetdata 3 ([`aced15b`](https://github.com/internetdata/mcp/commit/aced15be9a62a43dc6f33170bd9b12b78a50450d))

## 3.8.4 - 2026-11-29

### Fixes

- Read a lookup answered without a company or abuse contact, and name both when it is ([`2b82ca5`](https://github.com/internetdata/mcp/commit/2b82ca5855b095d78e70cf4555c4069b70cffe44))
- README and coverage notes: a lookup with no key answers the basics, and the company and abuse contact are paid ([`f6089a2`](https://github.com/internetdata/mcp/commit/f6089a29aeadaaf5a3aa323f2589cd16090cb3ae))

## 3.8.3 - 2026-11-28

### Fixes

- Re-pin the spec to 2026.11.28: the free plan is Free, its full answers daily ([`1ab1a86`](https://github.com/internetdata/mcp/commit/1ab1a86117ec7afbf0897271f8d2c49cc3119c4f))

## 3.8.2 - 2026-11-28

### Fixes

- Re-pin the spec to 2026.11.27: the plan key's description gives no count of Data plan keys ([`25e3e02`](https://github.com/internetdata/mcp/commit/25e3e025c2a0cdc7babfbb79e72606730ff4efa1))

## 3.8.1 - 2026-11-27

### Fixes

- Re-pin the spec to 2026.11.26: bot, carrier, satellite and service flags are a paid answer's ([`3e3b6f2`](https://github.com/internetdata/mcp/commit/3e3b6f2b1b0934a2d58ae46a91bc87d9d4ce0f36))

## 3.8.0 - 2026-11-25

### Features

- Take a visitor's User-Agent in lookup_ip and lookup_ips ([`ac78a06`](https://github.com/internetdata/mcp/commit/ac78a06c8cba6b46618993fdfbdccfd3874b6478))

### Fixes

- Re-pin the spec to 2026.11.25: a paid plan or the trial, in each field's words ([`ca64577`](https://github.com/internetdata/mcp/commit/ca645775b5161b058cb5319bcf0cba0d0bfad68e))

## 3.7.1 - 2026-11-24

### Fixes

- Re-pin the spec to 2026.11.23: each first and last seen day is a date ([`2e2fd37`](https://github.com/internetdata/mcp/commit/2e2fd37e20b8fcb76cf3486bc8d3ee6650f12661))

## 3.7.0 - 2026-11-23

### Features

- Re-pin the spec to 2026.11.22: whether a crawler or other bot uses an address ([`9b71a6e`](https://github.com/internetdata/mcp/commit/9b71a6e12b429809cc86cdb0f56060285847c198))
- Name what a paid domain answer adds in lookup_domain ([`cfe87be`](https://github.com/internetdata/mcp/commit/cfe87bef8f0c046ea022247ee074e7b2cdb27abc))

### Fixes

- Keep a request-answering lookup member out of coverage ([`77a0efe`](https://github.com/internetdata/mcp/commit/77a0efe7fcdd607289801b6af305710e0d3bd814))

## 3.6.3 - 2026-11-21

### Fixes

- Drop the plan split from the lookup tools' text ([`fb0903c`](https://github.com/internetdata/mcp/commit/fb0903c193cae2ea9685016f4e1986c254044bb4))

## 3.6.2 - 2026-11-20

### Fixes

- Tool text and README: the free trial without a count ([`ff6ca10`](https://github.com/internetdata/mcp/commit/ff6ca107b1de600e1f9931f544b550d6e2c11027))
- Take spec 2026.11.20: the trial without its count or period ([`9e4a858`](https://github.com/internetdata/mcp/commit/9e4a8583e66ba278bcb0ec2124a6296d5b9e8acd))

## 3.6.1 - 2026-11-18

### Fixes

- Name the server in every request's User-Agent ([`343c584`](https://github.com/internetdata/mcp/commit/343c5840a04a47d1a11b8c68d77cb54295e9da2b))

## 3.6.0 - 2026-11-17

### Features

- Take spec 2026.11.17: cap_reached on a paid answer past its overage cap ([`5760c57`](https://github.com/internetdata/mcp/commit/5760c57fb9288e81ec48a578eda4595998c654b8))

## 3.5.0 - 2026-11-16

### Fixes

- lookup_asn answers the first 100 of each neighbor list too ([`f7844c2`](https://github.com/internetdata/mcp/commit/f7844c290adced4a644c5cf76275aa2d6a1a7ca2))
- Admit a value the API adds to a list in an answer ([`07ff792`](https://github.com/internetdata/mcp/commit/07ff79276d45538968660127bb92a6053239911e))

## 3.4.0 - 2026-11-16

### Features

- Take spec 2026.11.15: an AS's rank, neighbors and hosted domains ([`85b13e3`](https://github.com/internetdata/mcp/commit/85b13e35f73fe89f8be455f8ea47007223577007))

## 3.3.2 - 2026-11-15

### Fixes

- Re-pin the spec to 2026.11.14: hosted_domains lists its 10 most popular ([`710917b`](https://github.com/internetdata/mcp/commit/710917bba0c426a1397675cccf360608397281f8))

## 3.3.1 - 2026-11-14

### Fixes

- list_databases: versions[].id is what the other database tools take ([`845da9e`](https://github.com/internetdata/mcp/commit/845da9e5fa431eede0d3da12a837341338a0aeb7))

## 3.3.0 - 2026-11-14

### Fixes

- lookup_asn answers a big AS's first 100 prefixes ([`d47e6cd`](https://github.com/internetdata/mcp/commit/d47e6cdc128f1df406e7504da7c98cb7852a9ec0))

## 3.2.0 - 2026-11-13

### Features

- Look up addresses, ASes and domains, and the key's plan and usage ([`51a9e9f`](https://github.com/internetdata/mcp/commit/51a9e9f26f4c6d27d437318aba1aec4d0b5d231d))

### Fixes

- Take spec 2026.11.13: the lookup and entitlement operations ([`e428da2`](https://github.com/internetdata/mcp/commit/e428da2ca58fbe6c570e4fc18228cdabc7c3ccac))

## 3.1.13 - 2026-11-12

### Features

- Install as a Gemini CLI extension ([`20b9fc1`](https://github.com/internetdata/mcp/commit/20b9fc139954b03e9c1a120b4cbbd8b1eb4134b6))

## 3.1.12 - 2026-11-08

### Fixes

- Take spec 2026.11.08: the token and revoke descriptions ([`44fbdd8`](https://github.com/internetdata/mcp/commit/44fbdd8b3ed6db74ab920934871584ff90389506))

## 3.1.11 - 2026-11-06

### Fixes

- Take spec 2026.11.05: the download's build parameter ([`3ac948b`](https://github.com/internetdata/mcp/commit/3ac948b3030f1c9555e2d24aaa4c90d18dc5dbdc))

## 3.1.10 - 2026-11-03

### Fixes

- Take spec 2026.11.02: ID, not id, in three output descriptions ([`8c6c4c0`](https://github.com/internetdata/mcp/commit/8c6c4c08cf0256197c9f2b63c5916f8f6e208218))

## 3.1.9 - 2026-11-02

### Fixes

- Write ID, not id, in the tool descriptions and README ([`1e01aed`](https://github.com/internetdata/mcp/commit/1e01aed7e45d50fd73630082155e3a1c41f4c22d))

## 3.1.8 - 2026-11-02

### Fixes

- Set openWorldHint false on every tool ([`b16c642`](https://github.com/internetdata/mcp/commit/b16c642d016650b81fb7049b41c7b51aff1ee78b))

## 3.1.7 - 2026-10-21

### Fixes

- Take spec 2026.10.21: a 403 for a refused address ([`dfa4ce3`](https://github.com/internetdata/mcp/commit/dfa4ce307910560abcdbffa76033901eb5c78a7d))

## 3.1.6 - 2026-10-19

### Fixes

- Take spec 2026.10.18: client_id_issued_at is int64 ([`9f35d11`](https://github.com/internetdata/mcp/commit/9f35d111b133126faae720dfd6a0acfb9801441f))
- List in the MCP registry as io.internetdata/mcp ([`3bd38e9`](https://github.com/internetdata/mcp/commit/3bd38e9e5ca24748db26cd5ddbfdf242c1928183))

## 3.1.5 - 2026-10-17

### Fixes

- Take spec 2026.10.16: dynamic client registration ([`d1e3c67`](https://github.com/internetdata/mcp/commit/d1e3c67c7c9cc823b2202a636378f0d03e9719ad))

## 3.1.4 - 2026-10-16

### Fixes

- Take spec 2026.10.15: three descriptions in US spelling ([`f84c67a`](https://github.com/internetdata/mcp/commit/f84c67abdceed92f761e6fde1a09ecba24818cf5))

## 3.1.3 - 2026-10-13

### Fixes

- Take spec 2026.10.13: Open databases come with a license ([`9326a1b`](https://github.com/internetdata/mcp/commit/9326a1b173760a4b18a009eba55676dfe72d5dc2))
- Refuse an argument a tool does not take, on every tool ([`55c824f`](https://github.com/internetdata/mcp/commit/55c824fb50d6841baa5686ed199501073ef749b5))

## 3.1.2 - 2026-10-10

### Fixes

- State destructiveHint on every tool ([`14f718b`](https://github.com/internetdata/mcp/commit/14f718b01206cc7868614affc191077e6b154bf6))

## 3.1.1 - 2026-10-10

### Fixes

- Take spec 2026.10.09: rotating a key needs apikeys.reveal ([`5c5fcbf`](https://github.com/internetdata/mcp/commit/5c5fcbff547e1be5d5274f71e6be2b084276087e))
- Trim the environment, and take a blank variable as unset ([`cb33f68`](https://github.com/internetdata/mcp/commit/cb33f68d33aed3ef332c6a2123f5c65de8ae8e5c))
- Refuse an argument list_databases does not take ([`6d1bcd9`](https://github.com/internetdata/mcp/commit/6d1bcd96ead953c9f4589905c076ddf9cb4f8147))
- README: name the Open databases, and show open in the example ([`89b2bbe`](https://github.com/internetdata/mcp/commit/89b2bbecc705e4b8d5e9e4b1521cf48adb632a35))

## 3.1.0 - 2026-10-09

### Features

- Take spec 2026.10.08: Open databases in two tools' answers ([`b8c1410`](https://github.com/internetdata/mcp/commit/b8c14109cf4254b94438c598959f789311aca870))

## 3.0.0 - 2026-10-07

### Breaking changes

- Serve MCP 2026-07-28 too, on MCP SDK v2; registerTools takes its Server ([`67125d5`](https://github.com/internetdata/mcp/commit/67125d515bcf639d49355da3a9311f5f1f2a6e76))

## 2.2.2 - 2026-10-03

### Features

- List the server in the official MCP registry on every release ([`b0ae688`](https://github.com/internetdata/mcp/commit/b0ae688c822fa35435ffbe792da78dee6724a3dd))

### Fixes

- Take spec 2026.10.03: database metadata needs no license ([`100f928`](https://github.com/internetdata/mcp/commit/100f9288cb84e24fb3cd6aa562cdfbfcee86d7a7))
- README: name the languages InternetData publishes, not frameworks ([`b682ba8`](https://github.com/internetdata/mcp/commit/b682ba80ec3736cf74b3568d0cca3d4c717cd7c3))
- README: list_databases answers every published database, with its standing ([`f0c84fe`](https://github.com/internetdata/mcp/commit/f0c84fe0bdb4afc149d9c75993f9179493836233))

## 2.2.1 - 2026-09-29

### Fixes

- README: link the evaluation request, not a mailbox ([`c8418b9`](https://github.com/internetdata/mcp/commit/c8418b97490d28cb167f080d6c7fdf579c90a7a9))

## 2.2.0 - 2026-09-27

### Features

- Take spec 2026.09.26: evaluation samples in three tools' answers ([`e7e4a69`](https://github.com/internetdata/mcp/commit/e7e4a69cb18af102b0edc1c8134d2ead01aada45))

### Fixes

- Publish each tool's title as annotations.title too ([`843c017`](https://github.com/internetdata/mcp/commit/843c0171bd7a56f20681955188775463e52d4548))

## 2.1.7 - 2026-09-24

### Fixes

- An unknown tool is invalid params, not an internal error ([`e1668be`](https://github.com/internetdata/mcp/commit/e1668be402e866a62166f2d62ac39277c6186d7c))
