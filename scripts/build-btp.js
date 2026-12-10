#!/usr/bin/env node
'use strict';

/**
 * Packages the documentation assistant for SAP BTP Cloud Foundry (see deploy/btp/README.md).
 *
 * Builds the chatbot (NestJS) and the docs UI, then assembles one pushable folder, dist/btp/app, that runs the SAP
 * approuter (login + routing) and the NestJS chatbot together in a single container (start-cf.js). The folder holds:
 *   - main.js          the chatbot bundle
 *   - start-cf.js      the launcher that runs the approuter and the chatbot side by side
 *   - xs-app.json      approuter routing (login on every route except the health check)
 *   - resources/       the docs UI, served by the approuter as static files
 *   - package.json     the approuter plus the chatbot's runtime dependencies (the CF buildpack installs them)
 *
 * One app means the approuter reaches the chatbot over localhost, so no app-to-app network policy is needed.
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
    appTemplateDir: path.join(ROOT, 'deploy/btp/app'),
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
    const { chatbotDist, docsDist, appTemplateDir, out, rootDir } = { ...DEFAULTS, ...options };
    requireFile(path.join(chatbotDist, 'main.js'), 'yarn nx build chatbot');
    requireFile(path.join(chatbotDist, 'package.json'), 'yarn nx build chatbot');
    requireFile(path.join(docsDist, 'index.html'), 'yarn nx run docs:compile:production-unoptimized --base-href=/');
    requireFile(path.join(appTemplateDir, 'xs-app.json'), 'it ships in deploy/btp/app');
    requireFile(path.join(appTemplateDir, 'start-cf.js'), 'it ships in deploy/btp/app');
    requireFile(path.join(appTemplateDir, 'package.json'), 'it ships in deploy/btp/app');

    const app = path.join(out, 'app');
    fs.rmSync(app, { recursive: true, force: true });
    fs.mkdirSync(app, { recursive: true });

    // The approuter and its routing/launcher come from the committed template.
    fs.cpSync(path.join(appTemplateDir, 'xs-app.json'), path.join(app, 'xs-app.json'));
    fs.cpSync(path.join(appTemplateDir, 'start-cf.js'), path.join(app, 'start-cf.js'));

    // The chatbot bundle plus the docs UI as the approuter's static resources.
    fs.copyFileSync(path.join(chatbotDist, 'main.js'), path.join(app, 'main.js'));
    fs.cpSync(docsDist, path.join(app, 'resources'), { recursive: true });

    // One package.json for the whole container: the approuter (from the template) plus the chatbot's runtime
    // dependencies. The chatbot bundle needs its npm dependencies at runtime; the Yarn 4 metadata (packageManager,
    // resolutions, yarn.lock) is dropped because the buildpack's Yarn cannot read it, so it installs with npm instead.
    const template = JSON.parse(fs.readFileSync(path.join(appTemplateDir, 'package.json'), 'utf8'));
    const generated = JSON.parse(fs.readFileSync(path.join(chatbotDist, 'package.json'), 'utf8'));
    const bundleSource = fs.readFileSync(path.join(chatbotDist, 'main.js'), 'utf8');
    const dependencies = runtimeDependencies(
        { ...template.dependencies, ...generated.dependencies },
        bundleSource,
        rootDir
    );
    fs.writeFileSync(
        path.join(app, 'package.json'),
        JSON.stringify(
            {
                name: template.name,
                version: template.version,
                private: true,
                description: template.description,
                scripts: { start: 'node start-cf.js' },
                engines: { node: NODE_ENGINE },
                dependencies
            },
            null,
            2
        ) + '\n'
    );

    return { app };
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
        const { app } = assemble();
        console.log(`✔ app → ${path.relative(ROOT, app)}`);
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
