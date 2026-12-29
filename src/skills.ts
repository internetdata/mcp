import { fileURLToPath } from 'node:url';

import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';

import type { SkillCatalog } from '@modelcontextprotocol/server/ext/skills';

/**
 * This package's skills, `skills/<name>/SKILL.md`, as the server hands them to an assistant. Built once a
 * process: it digests each file, and any number of servers share it. A skill that breaks a rule of the format
 * stops the start, since a client drops it without a word.
 */
export function packagedSkills(): Promise<SkillCatalog> {
    return loadSkills(fileURLToPath(new URL('../skills/', import.meta.url)), {
        strict: true,
        cacheHint: { ttlMs: 60 * 60 * 1000, cacheScope: 'public' },
    });
}
