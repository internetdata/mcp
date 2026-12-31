// How the server introduces itself, and the skills it hands an assistant.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { InternetData } from '@internetdata/internetdata';

import {
    accountInstructions, createServer, createTools, DELIVERY_INSTRUCTIONS, INSTRUCTIONS, packagedSkills,
} from '../dist/index.js';

// OpenAI and Claude Code both cut a server's instructions, the first keeping 512 characters.
test('the instructions say what the server is for before any client cuts them', () => {
    assert.ok(INSTRUCTIONS.length <= 4096);
    assert.match(INSTRUCTIONS.slice(0, 512), /VPN.*lookup_ips.*all of them\./s);
});

test('every packaged skill is served, by the name of its folder', async () => {
    const folders = readdirSync(new URL('../skills/', import.meta.url)).sort();
    const { entries } = await packagedSkills();
    assert.deepEqual(entries.map((e) => e.frontmatter.name).sort(), folders);
    for (const entry of entries) {
        assert.ok(entry.frontmatter.description.length <= 1024, `${entry.frontmatter.name}: description`);
    }
});

// A skill that names a tool this server lacks sends a model after nothing. `check_file` is the hosted
// server's alone and the delivery tools the local one's, so a skill may only offer them as ones that may be there.
test('a skill names only tools the server has', async () => {
    const tools = new Set(createTools({ client: new InternetData({ apiKey: 'k' }), deliveries: true })
        .map((d) => d.tool.name));
    for (const folder of readdirSync(new URL('../skills/', import.meta.url))) {
        const text = readFileSync(new URL(`../skills/${folder}/SKILL.md`, import.meta.url), 'utf8');
        const named = [...text.matchAll(
            /`((?:lookup|list|database|my|check|save|test|control|delete|delivery|usage|create|rotate|revoke)_[a-z_]+)`/g,
        )].map((m) => m[1]);
        for (const name of named.filter((n) => n !== 'check_file' && !/_v\d+$/.test(n))) {
            assert.ok(tools.has(name) || name === 'database_checksum', `${folder}: ${name}`);
        }
        if (named.includes('check_file')) {
            assert.match(text, /if .*`check_file` tool is offered/i, `${folder}: check_file is not on every server`);
        }
        if (named.some((n) => /deliver/.test(n))) {
            assert.match(text, /whether a `save_delivery` tool is offered/, `${folder}: not every server delivers`);
        }
    }
});

test('server instructions name only the account tool groups actually mounted', async () => {
    const client = new InternetData({ apiKey: 'k' });
    const skills = await packagedSkills();
    const instructionsFor = async (opts) => {
        const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
        const server = createServer({ tools: createTools({ client: client, ...opts }), skills: skills });
        const mcpClient = new Client({ name: 'test', version: '0' });
        await server.connect(serverSide);
        await mcpClient.connect(clientSide);
        try {
            return mcpClient.getInstructions();
        } finally {
            await mcpClient.close();
            await server.close();
        }
    };

    assert.equal(await instructionsFor({}), INSTRUCTIONS);

    const hosted = await instructionsFor({ account: { deliveries: true, usage: true } });
    assert.match(hosted, /save_delivery/);
    assert.match(hosted, /usage_series/);
    assert.match(hosted, /list_usage_alerts/);
    assert.doesNotMatch(hosted, /create_api_key|rotate_api_key|revoke_api_key|list_plans|payment links/);

    const full = await instructionsFor({ account: true });
    assert.equal(full, `${INSTRUCTIONS}\n\n${DELIVERY_INSTRUCTIONS}`);
    assert.equal(accountInstructions(['lookup_ip']), undefined);
});

for (const [era, versionNegotiation] of [
    ['2025-11-25', undefined],
    ['2026-07-28', { mode: { pin: '2026-07-28' } }],
]) {
    test(`the stdio server introduces itself to a ${era} client`, async () => {
        const client = new Client({ name: 'test', version: '0' }, { versionNegotiation: versionNegotiation });
        await client.connect(new StdioClientTransport({
            command: process.execPath,
            args: [fileURLToPath(new URL('../dist/stdio.js', import.meta.url))],
            env: { PATH: process.env.PATH ?? '' },
        }));
        try {
            assert.equal(client.getInstructions(), `${INSTRUCTIONS}\n\n${DELIVERY_INSTRUCTIONS}`);
            const info = client.getServerVersion();
            assert.equal(info.title, 'InternetData');
            assert.match(info.icons[0].src, /^data:image\/png;base64,/);
            assert.ok(JSON.stringify(info).length < 16_000, 'a client may drop a longer introduction');
        } finally {
            await client.close();
        }
    });
}
