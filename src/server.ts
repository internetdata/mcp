import { readFileSync } from 'node:fs';

import { McpServer } from '@modelcontextprotocol/server';

import type { SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import type { JSONObject } from '@modelcontextprotocol/server';
import type { ToolDef } from './tools.js';

import { DELIVERY_INSTRUCTIONS, INSTRUCTIONS } from './instructions.js';
import { registerTools } from './tools.js';

const VERSION = (JSON.parse(read('../package.json').toString()) as { version: string }).version;

const INFO = {
    name: 'internetdata',
    title: 'InternetData',
    version: VERSION,
    websiteUrl: 'https://internetdata.io',
    // Inline, since a client may load nothing from outside, and small, since every 2026-07-28 answer carries it.
    icons: [{
        src: `data:image/png;base64,${read('../assets/icon.png').toString('base64')}`,
        mimeType: 'image/png',
        sizes: ['64x64'],
    }],
};

export interface ServerParts {
    tools: ToolDef[];
    skills: SkillCatalog;
    /** What a transport offers beyond the tools and the skills, by its extension's ID. */
    extensions?: Record<string, JSONObject>;
}

/**
 * The server either transport serves, one instance per connection or request. The tools are mounted on the
 * low-level server underneath: `McpServer.registerTool` would serialize schemas of its own, where these are
 * the ones the API's spec declares.
 */
export function createServer({ tools, skills, extensions }: ServerParts): McpServer {
    const delivers = tools.some((d) => d.tool.name === 'save_delivery');
    const server = new McpServer(INFO, {
        capabilities: { tools: {}, ...(extensions !== undefined && { extensions: extensions }) },
        instructions: delivers ? `${INSTRUCTIONS}\n\n${DELIVERY_INSTRUCTIONS}` : INSTRUCTIONS,
        extensions: [skills],
    });
    registerTools(server.server, tools);
    return server;
}

function read(path: string): Buffer {
    return readFileSync(new URL(path, import.meta.url));
}
