#!/usr/bin/env node
'use strict';

/**
 * Single-container launcher for Cloud Foundry.
 *
 * Runs the SAP approuter and the NestJS chatbot side by side in one app, so the approuter forwards `/api/*` to the
 * chatbot over localhost. This avoids the app-to-app network policy (`cf add-network-policy`, which needs the
 * `network.write` UAA scope) that a two-app split would require.
 *
 *   CF router ──$PORT──▶ approuter (login, docs UI) ──/api/*──▶ http://localhost:CHATBOT_PORT (NestJS)
 *
 * If either child exits, the container exits too so Cloud Foundry restarts the whole app.
 */

const { spawn } = require('node:child_process');
const path = require('node:path');

// The approuter takes the port Cloud Foundry assigns; the chatbot gets a private loopback port next to it.
const cfPort = process.env.PORT || '8080';
const chatbotPort = process.env.CHATBOT_PORT || '8081';

const children = [];
let shuttingDown = false;

function shutdown(code) {
    if (shuttingDown) {
        return;
    }
    shuttingDown = true;
    for (const child of children) {
        child.kill('SIGTERM');
    }
    process.exit(code);
}

function start(name, args, extraEnv) {
    const child = spawn(process.execPath, args, {
        cwd: __dirname,
        stdio: 'inherit',
        env: { ...process.env, ...extraEnv }
    });
    child.on('exit', (code, signal) => {
        if (shuttingDown) {
            return;
        }
        console.error(`[start-cf] ${name} exited (code=${code}, signal=${signal ?? 'none'}); stopping the container`);
        shutdown(typeof code === 'number' && code !== 0 ? code : 1);
    });
    children.push(child);
}

for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => shutdown(0));
}

// NestJS chatbot on an internal loopback port; only the in-container approuter reaches it.
start('chatbot', [path.join(__dirname, 'main.js')], { PORT: chatbotPort, NODE_ENV: 'production' });

// Approuter on the Cloud Foundry port; its "chatbot" destination points at the loopback chatbot.
start('approuter', [path.join(__dirname, 'node_modules/@sap/approuter/approuter.js')], {
    PORT: cfPort,
    destinations: JSON.stringify([{ name: 'chatbot', url: `http://localhost:${chatbotPort}`, timeout: 60000 }])
});
