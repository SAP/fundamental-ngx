#!/usr/bin/env node
'use strict';

/**
 * `yarn start` entry point for the docs site with the documentation assistant.
 *
 * Reads ASSISTANT_BACKEND (process environment first, then apps/chatbot/.env.local):
 *   - netlify (default): `netlify dev` on :8888 serving Angular plus the /api/* Netlify Functions.
 *   - nest:              the NestJS server (apps/chatbot) on :3333 plus `nx serve docs` on :4200,
 *                        whose dev-server proxy (apps/docs/proxy.assistant.json) forwards /api/* to Nest.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { parseEnv } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT, 'apps/chatbot/.env.local');
const BACKENDS = ['netlify', 'nest'];
const DEFAULT_BACKEND = 'netlify';
// Two `nx serve` processes share one terminal in nest mode, so the interactive Nx TUI must be off.
const NX_PLAIN_OUTPUT = { NX_TUI: 'false' };

function resolveAssistantBackend({ env = process.env, envFilePath = ENV_FILE } = {}) {
    let value = env.ASSISTANT_BACKEND;
    if (value === undefined && fs.existsSync(envFilePath)) {
        value = parseEnv(fs.readFileSync(envFilePath, 'utf8')).ASSISTANT_BACKEND;
    }
    const backend = (value ?? '').trim().toLowerCase() || DEFAULT_BACKEND;
    if (!BACKENDS.includes(backend)) {
        throw new Error(`ASSISTANT_BACKEND must be one of: ${BACKENDS.join(', ')} (got "${value}")`);
    }
    return backend;
}

function commandsFor(backend) {
    if (backend === 'nest') {
        return [
            { name: 'nest', command: 'nx', args: ['serve', 'chatbot', '--output-style=stream'], env: NX_PLAIN_OUTPUT },
            {
                name: 'docs',
                command: 'nx',
                args: [
                    'serve',
                    'docs',
                    '--excludeTaskDependencies',
                    '--port=4200',
                    '--proxy-config=apps/docs/proxy.assistant.json',
                    '--output-style=stream'
                ],
                env: NX_PLAIN_OUTPUT
            }
        ];
    }
    return [
        {
            name: 'netlify',
            command: 'netlify',
            args: [
                'dev',
                '--filter',
                'docs',
                '--command',
                'yarn nx serve docs --excludeTaskDependencies --port=4200',
                '--target-port',
                '4200'
            ],
            env: { NPM_CONFIG_USERCONFIG: path.join(ROOT, '.npmrc') }
        }
    ];
}

function runAll(commands) {
    const children = commands.map(({ command, args, env }) =>
        spawn(command, args, {
            cwd: ROOT,
            stdio: 'inherit',
            env: { ...process.env, ...env },
            shell: process.platform === 'win32'
        })
    );
    let stopping = false;
    const stopAll = (signal) => {
        for (const child of children) {
            if (child.exitCode === null && child.signalCode === null) {
                child.kill(signal);
            }
        }
    };

    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, () => {
            stopping = true;
            stopAll(signal);
        });
    }

    children.forEach((child, index) => {
        child.on('exit', (code, signal) => {
            if (!stopping) {
                stopping = true;
                console.error(`\n• ${commands[index].name} exited (${signal ?? code}); stopping the others.`);
                stopAll('SIGTERM');
            }
            if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) {
                process.exit(code ?? 0);
            }
        });
    });
}

function main() {
    const catalog = spawnSync(process.execPath, [path.join(__dirname, 'ensure-mcp-catalog.js')], { stdio: 'inherit' });
    if (catalog.status !== 0) {
        process.exit(catalog.status ?? 1);
    }

    let backend;
    try {
        backend = resolveAssistantBackend();
    } catch (error) {
        console.error(`✖ ${error.message}`);
        process.exit(1);
    }

    console.log(
        backend === 'nest'
            ? '• Assistant backend: nest — open http://localhost:4200 (/api/* → Nest on :3333)'
            : '• Assistant backend: netlify — open http://localhost:8888 once Netlify Dev is ready'
    );
    runAll(commandsFor(backend));
}

if (require.main === module) {
    main();
}

module.exports = { BACKENDS, DEFAULT_BACKEND, commandsFor, resolveAssistantBackend };
