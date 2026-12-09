import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

type AssembleOptions = {
    chatbotDist: string;
    docsDist: string;
    appTemplateDir: string;
    out: string;
    rootDir: string;
};
type BtpBuilder = { assemble: (options: AssembleOptions) => { app: string } };

// The packaging script is a plain Node script in the repository root, tested here because it packages this app.
// eslint-disable-next-line @nx/enforce-module-boundaries
const builder = require('../../../scripts/build-btp.js') as BtpBuilder;

const REAL_APP_TEMPLATE_DIR = resolve(__dirname, '../../../deploy/btp/app');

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

function assemble(
    fixture = fixtureBuilds(),
    appTemplateDir = REAL_APP_TEMPLATE_DIR
): ReturnType<BtpBuilder['assemble']> {
    return builder.assemble({ ...fixture, appTemplateDir });
}

describe('build-btp packaging (single container)', () => {
    it('packages the chatbot bundle, launcher and approuter into one app', () => {
        const { app } = assemble();

        expect(readFileSync(join(app, 'main.js'), 'utf8')).toContain('console.log("server");');
        expect(existsSync(join(app, 'start-cf.js'))).toBe(true);
        expect(existsSync(join(app, 'xs-app.json'))).toBe(true);
        expect(existsSync(join(app, 'main.js.map'))).toBe(false);
    });

    it('serves the docs build as the approuter static resources', () => {
        const { app } = assemble();

        expect(readFileSync(join(app, 'resources/index.html'), 'utf8')).toBe('<html></html>');
        expect(existsSync(join(app, 'resources/assets/logo.svg'))).toBe(true);
    });

    it('starts the launcher and pins the chatbot runtime deps plus the approuter, without Yarn-only metadata', () => {
        const { app } = assemble();

        const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
        expect(manifest).toMatchObject({
            scripts: { start: 'node start-cf.js' },
            engines: { node: '22.x' }
        });
        expect(manifest.dependencies).toMatchObject({
            express: '5.2.1',
            ai: '7.0.131',
            // From the bundle's external requires, pinned to the installed version.
            '@modelcontextprotocol/sdk': '1.30.0',
            zod: '4.3.6'
        });
        // The approuter comes from the committed template, not the chatbot bundle.
        expect(manifest.dependencies['@sap/approuter']).toBeDefined();
        expect(manifest.packageManager).toBeUndefined();
        expect(manifest.resolutions).toBeUndefined();
        // The buildpack's Yarn cannot read a Yarn 4 lockfile; without one it installs with npm.
        expect(existsSync(join(app, 'yarn.lock'))).toBe(false);
    });

    it('fails when a required external package is not installed to take a version from', () => {
        const fixture = fixtureBuilds();
        require('node:fs').rmSync(join(fixture.rootDir, 'node_modules/zod'), { recursive: true });

        expect(() => assemble(fixture)).toThrow(/zod/);
    });

    it('replaces a previous package instead of mixing old and new files', () => {
        const fixture = fixtureBuilds();
        const first = assemble(fixture);
        write(join(first.app, 'resources/stale.html'), 'old');

        const second = assemble(fixture);

        expect(existsSync(join(second.app, 'resources/stale.html'))).toBe(false);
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

describe('approuter routing (single container)', () => {
    type Route = {
        source: string;
        destination?: string;
        localDir?: string;
        csrfProtection?: boolean;
        authenticationType?: string;
    };
    const config = (): { authenticationMethod: string; routes: Route[] } =>
        JSON.parse(readFileSync(join(REAL_APP_TEMPLATE_DIR, 'xs-app.json'), 'utf8'));

    it('forwards /api to the chatbot before the catch-all that serves the docs', () => {
        const routes = config().routes;

        const apiIndex = routes.findIndex((route) => route.source.includes('/api/') && route.destination === 'chatbot');
        const docsIndex = routes.findIndex((route) => route.localDir === 'resources');
        expect(apiIndex).toBeGreaterThanOrEqual(0);
        expect(apiIndex).toBeLessThan(docsIndex);
    });

    it('lets the docs UI POST to /api without a CSRF token it cannot fetch', () => {
        const api = config().routes.find((route) => route.source.includes('/api/') && route.csrfProtection === false);

        expect(api).toBeDefined();
    });

    it('exposes an unauthenticated health route ahead of the authenticated /api route', () => {
        const routes = config().routes;

        const healthIndex = routes.findIndex((route) => route.source.includes('health'));
        const apiIndex = routes.findIndex(
            (route) => route.source.includes('/api/') && route.authenticationType === 'xsuaa'
        );
        expect(routes[healthIndex]?.authenticationType).toBe('none');
        expect(healthIndex).toBeGreaterThanOrEqual(0);
        expect(healthIndex).toBeLessThan(apiIndex);
    });

    it('requires a login for every route except the health check', () => {
        const parsed = config();

        expect(parsed.authenticationMethod).toBe('route');
        for (const route of parsed.routes) {
            const expected = route.source.includes('health') ? 'none' : 'xsuaa';
            expect(route.authenticationType).toBe(expected);
        }
    });
});
