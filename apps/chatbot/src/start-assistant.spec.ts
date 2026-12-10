import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type LaunchCommand = { name: string; command: string; args: string[] };
type Launcher = {
    resolveAssistantBackend: (options: { env: Record<string, string | undefined>; envFilePath: string }) => string;
    commandsFor: (backend: string) => LaunchCommand[];
};

// The launcher is a plain Node script in the repository root, tested here because it starts this app.
// eslint-disable-next-line @nx/enforce-module-boundaries
const launcher = require('../../../scripts/start-assistant.js') as Launcher;

function envFile(contents: string): string {
    const path = join(mkdtempSync(join(tmpdir(), 'assistant-')), '.env.local');
    writeFileSync(path, contents);
    return path;
}

describe('start-assistant launcher', () => {
    it('defaults to netlify when nothing is configured', () => {
        expect(launcher.resolveAssistantBackend({ env: {}, envFilePath: '/nonexistent/.env.local' })).toBe('netlify');
    });

    it('reads ASSISTANT_BACKEND from the env file', () => {
        expect(launcher.resolveAssistantBackend({ env: {}, envFilePath: envFile('ASSISTANT_BACKEND=nest\n') })).toBe(
            'nest'
        );
    });

    it('lets the process environment override the file', () => {
        expect(
            launcher.resolveAssistantBackend({
                env: { ASSISTANT_BACKEND: 'netlify' },
                envFilePath: envFile('ASSISTANT_BACKEND=nest\n')
            })
        ).toBe('netlify');
    });

    it('rejects an unknown backend', () => {
        expect(() =>
            launcher.resolveAssistantBackend({ env: {}, envFilePath: envFile('ASSISTANT_BACKEND=vercel\n') })
        ).toThrow(/netlify, nest/);
    });

    it('runs Nest and the proxied docs server in nest mode', () => {
        const commands = launcher.commandsFor('nest');
        expect(commands.map((c) => [c.command, ...c.args].join(' '))).toEqual([
            'nx serve chatbot --output-style=stream',
            'nx serve docs --excludeTaskDependencies --port=4200 --proxy-config=apps/docs/proxy.assistant.json --output-style=stream'
        ]);
    });

    it('runs netlify dev in netlify mode', () => {
        const [netlify] = launcher.commandsFor('netlify');
        expect(netlify.command).toBe('netlify');
        expect(netlify.args.slice(0, 3)).toEqual(['dev', '--filter', 'docs']);
    });
});
