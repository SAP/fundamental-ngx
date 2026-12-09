import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

type AssembleOptions = {
    chatbotDist: string;
    docsDist: string;
    approuterDir: string;
    out: string;
    rootDir: string;
};
type BtpBuilder = { assemble: (options: AssembleOptions) => { chatbot: string; approuter: string } };

// The packaging script is a plain Node script in the repository root, tested here because it packages this app.
// eslint-disable-next-line @nx/enforce-module-boundaries
const builder = require('../../../scripts/build-btp.js') as BtpBuilder;

const REAL_APPROUTER_DIR = resolve(__dirname, '../../../deploy/btp/approuter');

function write(file: string, contents: string): void {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
}

function fixtureBuilds(): { chatbotDist: string; docsDist: string; out: string; rootDir: string } {
    const root = mkdtempSync(join(tmpdir(), 'btp-'));
    const chatbotDist = join(root, 'dist/apps/chatbot');
    const docsDist = join(root, 'dist/apps/docs');
    // Webpack leaves external packages as plain requires; Node built-ins and relative paths need no dependency.
    write(
        join(chatbotDist, 'main.js'),
        [
            'module.exports = require("express");',
            'module.exports = require("@modelcontextprotocol/sdk/server/mcp.js");',
            'module.exports = require("zod");',
            'module.exports = require("fs");',
            'module.exports = require("node:path");',
            'console.log("server");'
        ].join('\n')
    );
    write(join(root, 'node_modules/@modelcontextprotocol/sdk/package.json'), JSON.stringify({ version: '1.30.0' }));
    write(join(root, 'node_modules/zod/package.json'), JSON.stringify({ version: '4.3.6' }));
    write(join(chatbotDist, 'main.js.map'), '{}');
    write(join(chatbotDist, 'yarn.lock'), '# yarn berry lockfile');
    write(
        join(chatbotDist, 'package.json'),
        JSON.stringify({
            name: 'chatbot',
            version: '0.0.1',
            dependencies: { express: '5.2.1', ai: '7.0.131' },
            packageManager: 'yarn@4.18.1',
            resolutions: { nx: '24.0.2' },
            main: 'main.js'
        })
    );
    write(join(docsDist, 'index.html'), '<html></html>');
    write(join(docsDist, 'assets/logo.svg'), '<svg/>');
    return { chatbotDist, docsDist, out: join(root, 'dist/btp'), rootDir: root };
}

function assemble(fixture = fixtureBuilds(), approuterDir = REAL_APPROUTER_DIR): ReturnType<BtpBuilder['assemble']> {
    return builder.assemble({ ...fixture, approuterDir });
}

describe('build-btp packaging', () => {
    it('packages the chatbot with its runtime dependencies and without Yarn-only metadata', () => {
        const { chatbot } = assemble();

        const manifest = JSON.parse(readFileSync(join(chatbot, 'package.json'), 'utf8'));
        expect(readFileSync(join(chatbot, 'main.js'), 'utf8')).toContain('console.log("server");');
        expect(manifest).toMatchObject({
            main: 'main.js',
            scripts: { start: 'node main.js' },
            engines: { node: '22.x' },
            dependencies: { express: '5.2.1', ai: '7.0.131' }
        });
        expect(manifest.packageManager).toBeUndefined();
        expect(manifest.resolutions).toBeUndefined();
        // The buildpack's Yarn cannot read a Yarn 4 lockfile; without one it installs with npm.
        expect(existsSync(join(chatbot, 'yarn.lock'))).toBe(false);
        expect(existsSync(join(chatbot, 'main.js.map'))).toBe(false);
    });

    it('adds external packages the bundle requires but the generated dependency list misses', () => {
        const { chatbot } = assemble();

        const { dependencies } = JSON.parse(readFileSync(join(chatbot, 'package.json'), 'utf8'));
        // Pinned to the installed version, whole package name only, and nothing for Node built-ins.
        expect(dependencies).toEqual({
            express: '5.2.1',
            ai: '7.0.131',
            '@modelcontextprotocol/sdk': '1.30.0',
            zod: '4.3.6'
        });
    });

    it('fails when a required external package is not installed to take a version from', () => {
        const fixture = fixtureBuilds();
        require('node:fs').rmSync(join(fixture.rootDir, 'node_modules/zod'), { recursive: true });

        expect(() => assemble(fixture)).toThrow(/zod/);
    });

    it('packages the approuter with the docs build as its static resources', () => {
        const { approuter } = assemble();

        expect(JSON.parse(readFileSync(join(approuter, 'package.json'), 'utf8')).dependencies).toHaveProperty(
            '@sap/approuter'
        );
        expect(existsSync(join(approuter, 'xs-app.json'))).toBe(true);
        expect(readFileSync(join(approuter, 'resources/index.html'), 'utf8')).toBe('<html></html>');
        expect(existsSync(join(approuter, 'resources/assets/logo.svg'))).toBe(true);
    });

    it('replaces a previous package instead of mixing old and new files', () => {
        const fixture = fixtureBuilds();
        const first = assemble(fixture);
        write(join(first.approuter, 'resources/stale.html'), 'old');

        const second = assemble(fixture);

        expect(existsSync(join(second.approuter, 'resources/stale.html'))).toBe(false);
    });

    it.each([
        ['the chatbot bundle', 'chatbotDist', 'main.js'],
        ['the docs build', 'docsDist', 'index.html']
    ] as const)('fails with a clear message when %s is missing', (label, key, file) => {
        const fixture = fixtureBuilds();
        const missing = join(fixture[key], file);
        writeFileSync(missing, '');
        require('node:fs').rmSync(missing);

        expect(() => assemble(fixture)).toThrow(new RegExp(`${file}.*(build|Build)`));
        expect(label).toBeTruthy();
    });
});

describe('approuter routing', () => {
    const routes = (): Array<{ source: string; destination?: string; localDir?: string; csrfProtection?: boolean }> =>
        JSON.parse(readFileSync(join(REAL_APPROUTER_DIR, 'xs-app.json'), 'utf8')).routes;

    it('sends /api to the chatbot before the catch-all that serves the docs', () => {
        const all = routes();

        const apiIndex = all.findIndex((route) => route.source.includes('/api/'));
        const docsIndex = all.findIndex((route) => route.localDir === 'resources');
        expect(all[apiIndex]).toMatchObject({ destination: 'chatbot' });
        expect(apiIndex).toBeGreaterThanOrEqual(0);
        expect(apiIndex).toBeLessThan(docsIndex);
    });

    it('lets the docs UI POST to /api without a CSRF token it cannot fetch', () => {
        const api = routes().find((route) => route.source.includes('/api/'));

        expect(api?.csrfProtection).toBe(false);
    });

    it('requires a login for every route', () => {
        const config = JSON.parse(readFileSync(join(REAL_APPROUTER_DIR, 'xs-app.json'), 'utf8'));

        expect(config.authenticationMethod).toBe('route');
        for (const route of config.routes) {
            expect(route.authenticationType).toBe('xsuaa');
        }
    });
});
