#!/usr/bin/env node
/**
 * Copies the gitignored components.json into the dist package, bypassing
 * Nx's @nx/js:tsc asset globber which silently skips gitignored files.
 * Fails the build if the catalog is missing or empty.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(fileURLToPath(import.meta.url), '../../../..');
const src = join(root, 'libs/mcp-server/src/data/components.json');
const dest = join(root, 'dist/libs/mcp-server/src/data/components.json');

if (!existsSync(src)) {
    console.error(`ERROR: ${src} not found. Run 'nx run mcp-server:extract-metadata' first.`);
    process.exit(1);
}

const catalog = JSON.parse(readFileSync(src, 'utf8'));
const count = catalog?.components?.length ?? 0;

if (count === 0) {
    console.error(`ERROR: components.json exists but contains 0 components. Metadata extraction likely failed.`);
    process.exit(1);
}

mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log(`Copied components.json (${count} components) → ${dest}`);
