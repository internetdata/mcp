---
name: database-files
description: Look into the InternetData IP databases - what exists and which ones an organization holds, what is inside one, how big it is, whether a downloaded copy is intact, and why a download failed. Use when someone asks about the downloadable databases, their columns, sample rows, sizes, build dates, formats (CSV or MMDB), checksums, license standing or download history, or asks to have each new build sent to their own storage or a webhook.
---

# InternetData databases

1. Start with `list_databases`, which answers short: `detail: "full"` adds each family's summary, its files' formats and its sample. Every published family is listed with its `standing`: `licensed` means the organization holds it today, `expired` means the term ended, or is yet to begin where `starts` is a day still to come, `unlicensed` means it has never been bought. Never read an unlicensed or expired family as one they hold. A family marked `open` is an Open database, free under CC BY-SA 4.0. If you share the data itself, name InternetData and the license, with a link to each. Anything you publish that changes the data or builds on it, such as merging it into your own database, keeps that license and must say what you changed. Every organization holds a `standard` license to it from the start, which its `standing` reports like any other. A version's `sample_formats` lists the formats of its free evaluation sample, a small file cut from the real database that the person can download from the Databases page at https://app.internetdata.io/database/datasets, license or not.
2. Each family has a `base` ID, which is what a license names, and `versions[].id`, which is what every other database tool takes: pass `vpn_ip_v1`, never `vpn_ip`. If a tool answers `UNKNOWN_DATASET`, you probably passed the base.
3. To describe one, licensed or not, call `database_metadata` with the versioned ID. It answers the columns per format with their types, a few sample rows, the row count, the build date and the file size of each format. Show the columns as a table and the sample rows as they came, and use the sizes to say what a transfer will cost before anyone starts one.
4. To check a copy someone already has, call `database_checksum` with the versioned ID and the format, then compare against the file's own digest. In a terminal that is `sha256sum <file>` (or `shasum -a 256 <file>` on macOS). A mismatch means the file is truncated, corrupted or from a different build.
5. To explain a download that failed or stopped working, call `list_downloads`. It lists recent attempts newest first, refusals included, each with its `outcome` and `http_status`. Its `sample` flag is true for an evaluation sample rather than the database itself, and its `open` flag is true for a download of an Open database. It is a bounded window, so a database missing from it has not necessarily never been downloaded.
6. There is no download tool, on purpose: the files run to several GB, which is not something to pull into a conversation. Point people to the CLI, which verifies the checksum for them:

   ```console
   internetdata db download vpn_ip_v1
   internetdata db download vpn_ip_v1 --format mmdb vpn_ip_v1.mmdb
   ```

   or to the client libraries at https://github.com/internetdata, or the API at https://docs.internetdata.io.
7. To have each new build sent to them instead, to Amazon S3, S3-compatible storage, Google Cloud Storage, Azure Blob, SFTP, FTPS or a webhook, see whether a `save_delivery` tool is offered. If it isn't, that is set up on the Delivery page at https://app.internetdata.io/database/delivery, or with an API key as https://docs.internetdata.io/integrations/delivery-api says. If it is:
   - Settle with the person which databases (they hold a `licensed` standing), which format, and which place: a bucket, a folder in it. Prefer a way that takes no secret, a role on Amazon S3 or a grant on Google Cloud Storage, since a secret passed to a tool stays in the conversation.
   - Say what will be added and where the files will go, and get a yes. Then call `save_delivery` once with all of it: `kind`, `name`, `config` and `files`.
   - Do what `setup` says on their side, with their own `aws`, `gcloud` or `az` if you can run it, or hand it to them whole. Then `test_delivery`, and fix what a failed step names before you test again.
   - Once it passes, ask before `control_delivery` with `activate`, which starts the files coming. A minute or two later, read `delivery_history` and say what arrived, or what failed and why. For a webhook, pass its `id` with `webhook_events: true` and judge by each event's `status_code`, what the endpoint answered: without it, `ok` says only that the event was sent.
