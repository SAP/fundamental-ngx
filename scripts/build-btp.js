#!/usr/bin/env node
'use strict';

/**
 * Packages the documentation assistant for SAP BTP Cloud Foundry (see deploy/btp/README.md).
 *
 * Builds the chatbot (NestJS) and the docs UI, then assembles two pushable folders under dist/btp:
 *   - chatbot:   main.js + a package.json with only the runtime dependencies (the CF buildpack installs them)
 *   - approuter: the SAP approuter (login + routing) with the docs build as its static `resources`
 *
 * Usage: node scripts/build-btp.js [--assemble-only]
 */

const fs = require('node:fs');
const path = require('node:path');
const { builtinModules } = require('node:module');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULTS = {
    chatbotDist: path.join(ROOT, 'dist/apps/chatbot'),
    docsDist: path.join(ROOT, 'dist/apps/docs'),
    approuterDir: path.join(ROOT, 'deploy/btp/approuter'),
    out: path.join(ROOT, 'dist/btp'),
    rootDir: ROOT
};
// The NestJS server needs Node >= 22.12; the buildpack picks the newest available 22.x.
const NODE_ENGINE = '22.x';

function requireFile(file, hint) {
    if (!fs.existsSync(file)) {
        throw new Error(`${file} is missing. Build it first: ${hint}`);
    }
}

/**
 * Packages the bundle leaves external (webpack emits `module.exports = require("pkg/sub/path.js")`), by package name.
 * Node built-ins are not packages.
 */
function externalPackages(bundleSource) {
    const names = new Set();
    for (const [, specifier] of bundleSource.matchAll(/module\.exports\s*=\s*require\("([^"]+)"\)/g)) {
        if (specifier.startsWith('.') || specifier.startsWith('node:')) {
            continue;
        }
        const parts = specifier.split('/');
        const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
        if (!builtinModules.includes(name)) {
            names.add(name);
        }
    }
    return [...names];
}

/**
 * The dependency list Nx generates is built by static analysis and misses packages that only a lazily loaded module
 * requires (e.g. the MCP SDK), which would crash the app on Cloud Foundry while working in the repo. Add every external
 * the bundle requires, pinned to the version installed here.
 */
function runtimeDependencies(generatedDependencies, bundleSource, rootDir) {
    const dependencies = { ...generatedDependencies };
    for (const name of externalPackages(bundleSource)) {
        if (name in dependencies) {
            continue;
        }
        const manifest = path.join(rootDir, 'node_modules', name, 'package.json');
        if (!fs.existsSync(manifest)) {
            throw new Error(`The bundle requires "${name}" but it is not installed in ${rootDir}. Run yarn install.`);
        }
        dependencies[name] = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
    }
    return dependencies;
}

function assemble(options = {}) {
    const { chatbotDist, docsDist, approuterDir, out, rootDir } = { ...DEFAULTS, ...options };
    requireFile(path.join(chatbotDist, 'main.js'), 'yarn nx build chatbot');
    requireFile(path.join(chatbotDist, 'package.json'), 'yarn nx build chatbot');
    requireFile(path.join(docsDist, 'index.html'), 'yarn nx run docs:compile:production-unoptimized --base-href=/');
    requireFile(path.join(approuterDir, 'xs-app.json'), 'it ships in deploy/btp/approuter');

    const chatbot = path.join(out, 'chatbot');
    const approuter = path.join(out, 'approuter');
    fs.rmSync(chatbot, { recursive: true, force: true });
    fs.rmSync(approuter, { recursive: true, force: true });

    // Chatbot: the bundle needs its npm dependencies at runtime. Drop the Yarn 4 metadata (packageManager,
    // resolutions, yarn.lock): the buildpack's Yarn cannot read it, so it installs with npm instead.
    const generated = JSON.parse(fs.readFileSync(path.join(chatbotDist, 'package.json'), 'utf8'));
    const bundleSource = fs.readFileSync(path.join(chatbotDist, 'main.js'), 'utf8');
    const dependencies = runtimeDependencies(generated.dependencies, bundleSource, rootDir);
    fs.mkdirSync(chatbot, { recursive: true });
    fs.copyFileSync(path.join(chatbotDist, 'main.js'), path.join(chatbot, 'main.js'));
    fs.writeFileSync(
        path.join(chatbot, 'package.json'),
        JSON.stringify(
            {
                name: 'fd-assistant-chatbot',
                version: generated.version,
                private: true,
                main: 'main.js',
                scripts: { start: 'node main.js' },
                engines: { node: NODE_ENGINE },
                dependencies
            },
            null,
            2
        ) + '\n'
    );

    // Approuter: the template plus the docs UI as static resources.
    fs.cpSync(approuterDir, approuter, { recursive: true });
    fs.cpSync(docsDist, path.join(approuter, 'resources'), { recursive: true });

    return { chatbot, approuter };
}

function nx(...args) {
    return { command: process.execPath, args: [require.resolve('nx/bin/nx.js'), ...args] };
}

function buildCommands() {
    return [
        nx('build', 'chatbot'),
        // Same steps as the Netlify docs build (netlify.toml).
        nx(
            'run-many',
            '--target=generate',
            '--projects=ui5-webcomponents-base,ui5-webcomponents,ui5-webcomponents-ai,ui5-webcomponents-fiori'
        ),
        nx('run', 'mcp-server:extract-metadata'),
        nx('run', 'docs:compile:production-unoptimized', '--base-href=/')
    ];
}

function main() {
    try {
        if (!process.argv.includes('--assemble-only')) {
            for (const { command, args } of buildCommands()) {
                const result = spawnSync(command, args, {
                    cwd: ROOT,
                    stdio: 'inherit',
                    env: { ...process.env, NODE_OPTIONS: '--max_old_space_size=8192' }
                });
                if (result.status !== 0) {
                    throw new Error(`Build step failed: nx ${args.slice(1).join(' ')}`);
                }
            }
        }
        const { chatbot, approuter } = assemble();
        console.log(`✔ chatbot   → ${path.relative(ROOT, chatbot)}`);
        console.log(`✔ approuter → ${path.relative(ROOT, approuter)}`);
        console.log('Next: see deploy/btp/README.md');
    } catch (error) {
        console.error(`✖ ${error.message}`);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = { assemble, buildCommands, externalPackages };
