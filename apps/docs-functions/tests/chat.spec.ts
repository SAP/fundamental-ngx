import chat, { answerMentionsSelector, config } from '../src/chat';
import {
    APPROVED_READ_ONLY_TOOLS,
    CHAT_ORIGIN,
    DEPLOYED_ATTACHMENT_LIMIT_BYTES,
    DEPLOYED_CHAT_BODY_LIMIT_BYTES,
    FIXTURE_API_KEY,
    LOCAL_ATTACHMENT_LIMIT_BYTES,
    LOCAL_CHAT_BODY_LIMIT_BYTES,
    bodyWithExactJsonBytes,
    fakeAttachment,
    jsonRequest,
    replaceAttachmentDataUrl,
    responseEvents,
    sharedGeminiState,
    sharedMcpState
} from './fixtures/fakes';

jest.mock('@ai-sdk/mcp', () => ({
    createMCPClient: jest.fn(
        async ({
            transport,
            initializationOptions
        }: {
            transport: { url: string };
            initializationOptions?: { signal?: AbortSignal };
        }) => {
            const { sharedMcpState: mockedMcpState } = require('./fixtures/fakes') as typeof import('./fixtures/fakes');
            if (mockedMcpState.failCreate) {
                throw new Error('fixture adapter initialization secret');
            }
            if (initializationOptions?.signal) {
                mockedMcpState.initializationSignals.push(initializationOptions.signal);
            }
            mockedMcpState.openedUrls.push(transport.url);
            return {
                tools: async (options?: { signal?: AbortSignal }) => {
                    if (options?.signal) {
                        mockedMcpState.operationSignals.push(options.signal);
                    }
                    if (mockedMcpState.blockTools) {
                        return new Promise((resolve, reject) => {
                            if (options?.signal?.aborted) {
                                reject(new Error('fixture MCP operation aborted'));
                                return;
                            }
                            options?.signal?.addEventListener(
                                'abort',
                                () => reject(new Error('fixture MCP operation aborted')),
                                { once: true }
                            );
                            void resolve;
                        });
                    }
                    return Object.fromEntries(mockedMcpState.toolNames.map((name) => [name, { description: name }]));
                },
                callTool: async ({
                    name,
                    arguments: args,
                    options
                }: {
                    name: string;
                    arguments: unknown;
                    options?: { signal?: AbortSignal };
                }) => {
                    mockedMcpState.calls.push({ name, args });
                    if (options?.signal) {
                        mockedMcpState.operationSignals.push(options.signal);
                    }
                    if (mockedMcpState.blockTools) {
                        return new Promise((resolve, reject) => {
                            if (options?.signal?.aborted) {
                                reject(new Error('fixture MCP operation aborted'));
                                return;
                            }
                            options?.signal?.addEventListener(
                                'abort',
                                () => reject(new Error('fixture MCP operation aborted')),
                                { once: true }
                            );
                            void resolve;
                        });
                    }
                    if (mockedMcpState.failTools) {
                        throw new Error('fixture MCP failure');
                    }
                    const result =
                        name === 'search_components'
                            ? { results: [{ name: 'DialogComponent', selector: 'fd-dialog' }] }
                            : {
                                  name: 'DialogComponent',
                                  selector: 'fd-dialog',
                                  docsUrl: require('./fixtures/fakes').FIXTURE_DOCS_URL
                              };
                    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
                },
                close: async () => {
                    mockedMcpState.closeCalls += 1;
                }
            };
        }
    )
}));

jest.mock('@ai-sdk/google', () => ({
    createGoogleGenerativeAI: jest.fn(({ apiKey }: { apiKey: string }) => {
        const { sharedGeminiState: mockedGeminiState } =
            require('./fixtures/fakes') as typeof import('./fixtures/fakes');
        mockedGeminiState.keys.push(apiKey);
        return () => ({ provider: 'fixture-gemini' });
    })
}));

jest.mock('@ai-sdk/groq', () => ({
    createGroq: jest.fn(({ apiKey }: { apiKey: string }) => {
        const { sharedGeminiState: mockedModelState } =
            require('./fixtures/fakes') as typeof import('./fixtures/fakes');
        mockedModelState.keys.push(apiKey);
        return (modelId: string) => ({ provider: 'fixture-groq', modelId });
    })
}));

jest.mock('@ai-sdk/anthropic', () => ({
    createAnthropic: jest.fn(({ apiKey }: { apiKey: string }) => {
        const { sharedGeminiState: mockedModelState } =
            require('./fixtures/fakes') as typeof import('./fixtures/fakes');
        mockedModelState.keys.push(apiKey);
        return () => ({ provider: 'fixture-anthropic' });
    })
}));

jest.mock('@jerome-benoit/sap-ai-provider/v4', () => ({
    createSAPAIProvider: jest.fn((settings: { resourceGroup?: string }) => {
        const { sharedGeminiState: mockedModelState } =
            require('./fixtures/fakes') as typeof import('./fixtures/fakes');
        mockedModelState.aiCoreSettings.push(settings);
        return (modelId: string) => ({ provider: 'fixture-aicore', modelId });
    })
}));

jest.mock('ai', () => ({
    convertToModelMessages: async (messages: unknown) => messages,
    stepCountIs: (value: number) => ({ type: 'step-count', value }),
    streamText: (options: unknown) => {
        const { sharedGeminiState: mockedGeminiState } =
            require('./fixtures/fakes') as typeof import('./fixtures/fakes');
        const { abortSignal, toolChoice } = options as { abortSignal: AbortSignal; toolChoice?: string };
        mockedGeminiState.calls += 1;
        mockedGeminiState.options.push(options);
        mockedGeminiState.abortSignals.push(abortSignal);
        mockedGeminiState.prompts.push(JSON.stringify(options));
        // The tools-disabled synthesis fallback is the only call made with toolChoice 'none'.
        const isSynthesis = toolChoice === 'none';
        return {
            textStream: (async function* () {
                const empty = isSynthesis ? mockedGeminiState.emptySynthesis : mockedGeminiState.emptyStream;
                if (!empty) {
                    yield isSynthesis ? 'fixture synthesis answer' : 'fixture answer';
                }
                if (mockedGeminiState.blockStream) {
                    await new Promise((_, reject) => {
                        if (abortSignal.aborted) {
                            reject(new Error('fixture aborted'));
                            return;
                        }
                        abortSignal.addEventListener('abort', () => reject(new Error('fixture aborted')), {
                            once: true
                        });
                    });
                }
            })(),
            response: Promise.resolve({ messages: mockedGeminiState.responseMessages }),
            responseMessages: Promise.resolve(mockedGeminiState.responseMessages),
            toTextStreamResponse: () => new Response('fixture answer'),
            toUIMessageStreamResponse: () => new Response('fixture answer')
        };
    }
}));

describe('/api/chat request and orchestration contract', () => {
    const providerEnvironmentKeys = [
        'NETLIFY_DEV',
        'GOOGLE_GENERATIVE_AI_API_KEY',
        'GROQ_API_KEY',
        'ANTHROPIC_BASE_URL',
        'ANTHROPIC_API_KEY',
        'CHAT_MODEL',
        'VCAP_SERVICES',
        'AICORE_SERVICE_KEY',
        'AICORE_RESOURCE_GROUP'
    ] as const;
    const originalProviderEnvironment = Object.fromEntries(
        providerEnvironmentKeys.map((key) => [key, process.env[key]])
    );

    beforeEach(() => {
        sharedMcpState.openedUrls.length = 0;
        sharedMcpState.closeCalls = 0;
        sharedMcpState.calls.length = 0;
        sharedMcpState.operationSignals.length = 0;
        sharedMcpState.initializationSignals.length = 0;
        sharedMcpState.toolNames = [...APPROVED_READ_ONLY_TOOLS];
        sharedMcpState.blockTools = false;
        sharedMcpState.failTools = false;
        sharedMcpState.failCreate = false;
        sharedGeminiState.keys.length = 0;
        sharedGeminiState.aiCoreSettings.length = 0;
        sharedGeminiState.prompts.length = 0;
        sharedGeminiState.options.length = 0;
        sharedGeminiState.abortSignals.length = 0;
        sharedGeminiState.calls = 0;
        sharedGeminiState.blockStream = false;
        sharedGeminiState.emptyStream = false;
        sharedGeminiState.emptySynthesis = false;
        sharedGeminiState.responseMessages = [];
        sharedGeminiState.streamErrorAfterStart = false;
        delete process.env.MCP_SERVER_URL;
        providerEnvironmentKeys.forEach((key) => delete process.env[key]);
    });

    afterAll(() => {
        providerEnvironmentKeys.forEach((key) => {
            const value = originalProviderEnvironment[key];
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        });
    });

    const validBody = { messages: [{ role: 'user', content: 'How do I use fd-dialog?' }] };
    const validRequest = (body: unknown = validBody, init: RequestInit = {}): Request => {
        if (init.method && init.method !== 'POST') {
            return new Request(CHAT_ORIGIN + '/api/chat', {
                method: init.method,
                headers: { 'content-type': 'application/json', 'x-gemini-api-key': FIXTURE_API_KEY, ...init.headers }
            });
        }
        return jsonRequest(CHAT_ORIGIN + '/api/chat', body, {
            ...init,
            headers: { 'x-gemini-api-key': FIXTURE_API_KEY, ...init.headers }
        });
    };
    const attachmentBody = (
        attachments: unknown[],
        content = 'Explain fd-dialog with these files'
    ): { messages: [{ role: 'user'; content: string; attachments: unknown[] }] } => ({
        messages: [{ role: 'user', content, attachments }]
    });
    const modelOptions = (): { messages: Array<{ role: string; content: unknown }> } =>
        sharedGeminiState.options[0] as { messages: Array<{ role: string; content: unknown }> };

    it('exports a 10/minute IP-and-domain rate limit', () => {
        expect(config).toEqual({
            rateLimit: { windowSize: 60, windowLimit: 10, aggregateBy: ['ip', 'domain'] }
        });
    });

    it('resolves the same-origin MCP endpoint from the incoming chat request', async () => {
        await chat(validRequest());

        expect(sharedMcpState.openedUrls).toEqual([CHAT_ORIGIN + '/api/mcp']);
    });

    it('always streams the synthesized answer, never the agentic loop narration', async () => {
        // The agentic (gather) call yields 'fixture answer'; the tools-disabled
        // synthesis call yields 'fixture synthesis answer'. Only the synthesis must
        // reach the user — the agentic text is suppressed so planning narration is
        // never shown.
        const response = await chat(validRequest());

        expect(response.status).toBe(200);
        const events = await responseEvents(response);
        expect(events).toEqual(expect.arrayContaining([{ type: 'text-delta', text: 'fixture synthesis answer' }]));
        expect(events.some((event) => event.type === 'text-delta' && event.text === 'fixture answer')).toBe(false);
        expect(events.at(-1)).toEqual({ type: 'done' });
        expect(events.some((event) => event.type === 'error')).toBe(false);
        // One agentic (gather) call plus exactly one tools-disabled synthesis call.
        expect(sharedGeminiState.calls).toBe(2);
        const synthesisOptions = sharedGeminiState.options.at(-1) as {
            toolChoice?: string;
            messages?: Array<{ role: string; content: unknown }>;
        };
        expect(synthesisOptions.toolChoice).toBe('none');
        // The synthesis call must end with an explicit user turn telling the model to
        // answer now — without it the model has no prompt to speak and stays silent.
        const lastMessage = synthesisOptions.messages?.at(-1);
        expect(lastMessage?.role).toBe('user');
        expect(JSON.stringify(lastMessage?.content)).toMatch(/final answer/i);
    });

    it('emits an error when the synthesis produces no text', async () => {
        sharedGeminiState.emptySynthesis = true;

        const response = await chat(validRequest());

        expect(response.status).toBe(200);
        const events = await responseEvents(response);
        expect(events.at(-2)).toEqual(expect.objectContaining({ type: 'error' }));
        expect(events.at(-1)).toEqual({ type: 'done' });
        expect(sharedGeminiState.calls).toBe(2);
    });

    describe('answerMentionsSelector (source filtering)', () => {
        it('matches a plain selector named in the answer', () => {
            expect(answerMentionsSelector('Use the fd-message-strip component.', 'fd-message-strip')).toBe(true);
        });

        it('matches via the dasherized form inside a compound selector', () => {
            expect(answerMentionsSelector('Use fd-message-strip.', '[fdMessageStrip], [fd-message-strip]')).toBe(true);
        });

        it('does not match a component the answer never names', () => {
            expect(
                answerMentionsSelector(
                    'For a dismissable notification, use fd-message-strip.',
                    '[fdNotificationFooterContent], [fd-notification-footer-content]'
                )
            ).toBe(false);
        });
    });

    it.each([
        ['hello', 'Hello! Ask me about Fundamental NGX components, setup, APIs, or examples.'],
        ['what is the weather?', 'I can only help with Fundamental NGX documentation questions.']
    ])(
        'classifies %s before MCP/model creation and emits the deterministic response without metadata',
        async (question, text) => {
            const response = await chat(validRequest({ messages: [{ role: 'user', content: question }] }));

            expect(response.status).toBe(200);
            const events = await responseEvents(response);
            expect(events).toEqual([{ type: 'text-delta', text }, { type: 'sources', items: [] }, { type: 'done' }]);
            expect(sharedMcpState.openedUrls).toEqual([]);
            expect(sharedGeminiState.calls).toBe(0);
            expect(JSON.stringify(events)).not.toContain('unknown');
        }
    );

    it('uses a valid absolute MCP_SERVER_URL override instead of same-origin resolution', async () => {
        process.env.MCP_SERVER_URL = 'https://separate-mcp.example.test/api/mcp';

        await chat(validRequest());

        expect(sharedMcpState.openedUrls).toEqual(['https://separate-mcp.example.test/api/mcp']);
    });

    it.each(['javascript:alert(1)', 'file:///tmp/mcp', '/attacker-controlled-mcp'])(
        'rejects an invalid MCP_SERVER_URL protocol or non-absolute override: %s',
        async (url) => {
            process.env.MCP_SERVER_URL = url;

            const response = await chat(validRequest());

            expect(response.status).toBe(500);
            expect(sharedMcpState.openedUrls).toEqual([]);
        }
    );

    it('never accepts an MCP URL supplied by the request body or query string', async () => {
        const response = await chat(
            jsonRequest(
                CHAT_ORIGIN + '/api/chat?MCP_SERVER_URL=https://attacker.example',
                {
                    mcpServerUrl: 'https://attacker.example',
                    messages: [{ role: 'user', content: 'Find fd-dialog' }]
                },
                { headers: { 'x-gemini-api-key': FIXTURE_API_KEY } }
            )
        );

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(sharedMcpState.openedUrls).not.toContain('https://attacker.example');
    });

    it.each(['GET', 'PUT', 'PATCH', 'DELETE'])('enforces POST-only chat: %s', async (method) => {
        const response = await chat(validRequest(undefined, { method }));

        expect(response.status).toBe(405);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('rejects non-JSON requests before opening MCP or invoking Gemini', async () => {
        const response = await chat(
            new Request(CHAT_ORIGIN + '/api/chat', {
                method: 'POST',
                headers: { 'content-type': 'text/plain', 'x-gemini-api-key': FIXTURE_API_KEY },
                body: 'messages'
            })
        );

        expect(response.status).toBe(415);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('requires a supported API key header and never starts expensive work without it', async () => {
        const request = jsonRequest(CHAT_ORIGIN + '/api/chat', validBody);
        const response = await chat(request);

        expect(response.status).toBe(401);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('uses a browser-supplied Groq key with the internal Qwen model', async () => {
        const response = await chat(
            jsonRequest(CHAT_ORIGIN + '/api/chat', validBody, {
                headers: { 'x-groq-api-key': 'groq-fixture-key' }
            })
        );
        await response.text();
        const options = sharedGeminiState.options[0] as { model: { provider: string; modelId: string } };

        expect(response.status).toBe(200);
        expect(sharedGeminiState.keys).toEqual(['groq-fixture-key']);
        expect(options.model).toEqual({ provider: 'fixture-groq', modelId: 'qwen/qwen3.8-27b' });
    });

    it('rejects ambiguous browser credentials before MCP or model work', async () => {
        const response = await chat(
            jsonRequest(CHAT_ORIGIN + '/api/chat', validBody, {
                headers: {
                    'x-gemini-api-key': FIXTURE_API_KEY,
                    'x-groq-api-key': 'groq-fixture-key'
                }
            })
        );

        expect(response.status).toBe(400);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('keeps the server-side provider unavailable to deployed requests', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'local-fixture-key';

        const response = await chat(jsonRequest(CHAT_ORIGIN + '/api/chat', validBody));

        expect(response.status).toBe(401);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('detects and uses a server-side Google provider only in local Netlify Dev', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'local-fixture-key';

        const statusResponse = await chat(new Request('http://localhost:8888/api/chat'));
        const response = await chat(jsonRequest('http://localhost:8888/api/chat', validBody));
        await response.text();

        await expect(statusResponse.json()).resolves.toEqual({
            localProvider: true,
            attachmentLimitBytes: LOCAL_ATTACHMENT_LIMIT_BYTES
        });
        expect(statusResponse.headers.get('cache-control')).toBe('no-store');
        expect(sharedGeminiState.keys).toEqual(['local-fixture-key']);
        // Agentic gather call + tools-disabled synthesis call.
        expect(sharedGeminiState.calls).toBe(2);
    });

    it('uses the local Anthropic-compatible proxy without exposing its credentials', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.ANTHROPIC_BASE_URL = 'http://localhost:6655/anthropic/v1';
        process.env.ANTHROPIC_API_KEY = 'local-anthropic-fixture-key';

        const response = await chat(jsonRequest('http://127.0.0.1:8888/api/chat', validBody));
        const responseText = await response.text();
        const options = sharedGeminiState.options[0] as {
            model: { provider: string };
            providerOptions: { anthropic: { toolStreaming: boolean } };
        };

        expect(response.status).toBe(200);
        expect(options.model.provider).toBe('fixture-anthropic');
        expect(options.providerOptions).toEqual({ anthropic: { toolStreaming: false } });
        expect(responseText).not.toContain('local-anthropic-fixture-key');
    });

    describe('SAP AI Core provider', () => {
        const aiCoreBinding = JSON.stringify({
            aicore: [
                {
                    name: 'ai-core',
                    label: 'aicore',
                    credentials: { clientid: 'fixture-id', clientsecret: 'fixture-secret' }
                }
            ]
        });
        const keylessDeployedRequest = (body: unknown = validBody): Request =>
            jsonRequest(CHAT_ORIGIN + '/api/chat', body);

        it('uses the bound AI Core service for a deployed request without any browser key', async () => {
            process.env.VCAP_SERVICES = aiCoreBinding;

            const response = await chat(keylessDeployedRequest());
            const responseText = await response.text();
            const options = sharedGeminiState.options[0] as { model: unknown; providerOptions?: unknown };

            expect(response.status).toBe(200);
            expect(options.model).toEqual({ provider: 'fixture-aicore', modelId: 'anthropic--claude-4.5-haiku' });
            expect(options.providerOptions).toBeUndefined();
            expect(sharedGeminiState.aiCoreSettings).toEqual([{ resourceGroup: 'default' }]);
            expect(responseText).not.toMatch(/fixture-secret|fixture-id/);
        });

        it('honours the configured model and resource group', async () => {
            process.env.VCAP_SERVICES = aiCoreBinding;
            process.env.CHAT_MODEL = 'anthropic--claude-5.5-haiku';
            process.env.AICORE_RESOURCE_GROUP = 'docs';

            await chat(keylessDeployedRequest());
            const options = sharedGeminiState.options[0] as { model: unknown };

            expect(options.model).toEqual({ provider: 'fixture-aicore', modelId: 'anthropic--claude-5.5-haiku' });
            expect(sharedGeminiState.aiCoreSettings).toEqual([{ resourceGroup: 'docs' }]);
        });

        it('prefers a key supplied by the browser over the bound service', async () => {
            process.env.VCAP_SERVICES = aiCoreBinding;

            await chat(validRequest());

            expect(sharedGeminiState.keys).toEqual([FIXTURE_API_KEY]);
            expect(sharedGeminiState.aiCoreSettings).toEqual([]);
        });

        it('stays unauthorized when VCAP_SERVICES has no AI Core binding', async () => {
            process.env.VCAP_SERVICES = JSON.stringify({ xsuaa: [{ name: 'uaa' }] });

            const response = await chat(keylessDeployedRequest());

            expect(response.status).toBe(401);
            expect(sharedMcpState.openedUrls).toEqual([]);
        });

        it('stays unauthorized when VCAP_SERVICES is not valid JSON', async () => {
            process.env.VCAP_SERVICES = '{not json';

            const response = await chat(keylessDeployedRequest());

            expect(response.status).toBe(401);
        });

        it('does not trust a bare AICORE_SERVICE_KEY for deployed requests', async () => {
            process.env.AICORE_SERVICE_KEY = '{"clientid":"fixture"}';

            const response = await chat(keylessDeployedRequest());

            expect(response.status).toBe(401);
            expect(sharedGeminiState.aiCoreSettings).toEqual([]);
        });

        it('accepts AICORE_SERVICE_KEY in local development only', async () => {
            process.env.NETLIFY_DEV = 'true';
            process.env.AICORE_SERVICE_KEY = '{"clientid":"fixture"}';

            const status = await chat(new Request('http://localhost:8888/api/chat'));
            const response = await chat(jsonRequest('http://localhost:8888/api/chat', validBody));
            await response.text();

            await expect(status.json()).resolves.toEqual({
                localProvider: true,
                attachmentLimitBytes: LOCAL_ATTACHMENT_LIMIT_BYTES,
                attachmentsSupported: false
            });
            expect(response.status).toBe(200);
            expect(sharedGeminiState.aiCoreSettings).toEqual([{ resourceGroup: 'default' }]);
        });

        it('reports the bound AI Core service to deployed clients so they need no key', async () => {
            process.env.VCAP_SERVICES = aiCoreBinding;

            const status = await chat(new Request(CHAT_ORIGIN + '/api/chat'));
            const body = await status.json();

            expect(status.status).toBe(200);
            expect(status.headers.get('cache-control')).toBe('no-store');
            expect(body).toEqual({
                localProvider: true,
                attachmentLimitBytes: DEPLOYED_ATTACHMENT_LIMIT_BYTES,
                attachmentsSupported: false
            });
            expect(JSON.stringify(body)).not.toMatch(/fixture-secret|fixture-id|aicore|haiku/i);
        });

        it('keeps GET unavailable for deployed requests without a bound AI Core service', async () => {
            const status = await chat(new Request(CHAT_ORIGIN + '/api/chat'));

            expect(status.status).toBe(405);
        });

        it('rejects attachments before any model or MCP work', async () => {
            process.env.VCAP_SERVICES = aiCoreBinding;

            const response = await chat(keylessDeployedRequest(attachmentBody([fakeAttachment('image/png')])));

            expect(response.status).toBe(400);
            expect(sharedMcpState.openedUrls).toEqual([]);
            expect(sharedGeminiState.calls).toBe(0);
        });
    });

    it.each([
        {},
        { messages: [] },
        { messages: 'not-an-array' },
        { messages: [{ role: 'user', content: '' }] },
        { messages: [{ role: 'assistant', content: 'no user question' }] },
        { messages: [{ role: 'user', content: '   ' }] }
    ])('rejects invalid or empty messages: %j', async (body) => {
        const response = await chat(validRequest(body));

        expect(response.status).toBe(400);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('rejects a chat body over 256 KB before opening MCP or invoking Gemini', async () => {
        const response = await chat(validRequest({ messages: [{ role: 'user', content: 'x'.repeat(256 * 1024) }] }));

        expect(response.status).toBe(413);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('sets no-store on validation errors as well as successful responses', async () => {
        const response = await chat(new Request(CHAT_ORIGIN + '/api/chat', { method: 'GET' }));

        expect(response.headers.get('cache-control')).toBe('no-store');
    });

    it('passes only the seven approved read-only tools to the model', async () => {
        sharedMcpState.toolNames.push('delete_component', 'run_shell');

        await chat(validRequest());

        expect(sharedGeminiState.keys).toEqual([FIXTURE_API_KEY]);
        // Two model calls: the agentic gather and the tools-disabled synthesis.
        expect(sharedGeminiState.options).toHaveLength(2);
        const options = sharedGeminiState.options[0] as { tools: Record<string, unknown> };
        expect(Object.keys(options.tools)).toEqual(APPROVED_READ_ONLY_TOOLS);
    });

    it('fails before model execution when an approved tool is missing', async () => {
        sharedMcpState.toolNames = APPROVED_READ_ONLY_TOOLS.slice(0, -1);

        const response = await chat(validRequest());

        expect(response.status).toBe(500);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('requires successful MCP evidence before a substantive answer', async () => {
        sharedMcpState.toolNames = [];

        const response = await chat(validRequest());

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('closes MCP after successful orchestration', async () => {
        const response = await chat(validRequest());
        await response.text();

        expect(sharedMcpState.closeCalls).toBe(1);
        expect(sharedGeminiState.abortSignals[0]?.aborted).toBe(true);
    });

    it('closes MCP after an orchestration error', async () => {
        sharedMcpState.failTools = true;

        await chat(validRequest());

        expect(sharedMcpState.closeCalls).toBe(1);
    });

    it('uses the bounded orchestration settings and propagates cancellation/deadlines', async () => {
        jest.useFakeTimers();
        try {
            await chat(validRequest());

            const options = sharedGeminiState.options[0] as {
                stopWhen: unknown;
                prepareStep: (options: { stepNumber: number }) => { toolChoice: string };
                maxOutputTokens: number;
                temperature: number;
                maxRetries: number;
                abortSignal?: AbortSignal;
            };
            expect(options.stopWhen).toEqual({ type: 'step-count', value: 4 });
            expect(options.prepareStep({ stepNumber: 0 })).toEqual({ toolChoice: 'required' });
            expect(options.prepareStep({ stepNumber: 1 })).toEqual({ toolChoice: 'auto' });
            expect(options.prepareStep({ stepNumber: 3 })).toEqual({ toolChoice: 'none' });
            expect(options.maxOutputTokens).toBe(4096);
            expect(options.temperature).toBe(0.1);
            expect(options.maxRetries).toBe(1);
            expect(options.abortSignal).toBeInstanceOf(AbortSignal);
        } finally {
            jest.useRealTimers();
        }
    });

    it('fails cleanly at the 10-second MCP operation deadline and closes the client', async () => {
        jest.useFakeTimers();
        sharedMcpState.blockTools = true;
        try {
            const responsePromise = chat(validRequest());
            await jest.advanceTimersByTimeAsync(10_000);
            const response = await responsePromise;

            expect(response.status).toBeGreaterThanOrEqual(400);
            expect(sharedMcpState.closeCalls).toBe(1);
            expect(sharedMcpState.operationSignals[0]?.aborted).toBe(true);
        } finally {
            jest.useRealTimers();
        }
    });

    it('enforces the 50-second overall deadline after MCP evidence succeeds', async () => {
        jest.useFakeTimers();
        sharedGeminiState.blockStream = true;
        try {
            const response = await chat(validRequest());
            const eventsPromise = responseEvents(response);
            await jest.advanceTimersByTimeAsync(50_000);
            const events = await eventsPromise;

            expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'text-delta' })]));
            expect(events.at(-2)).toEqual(expect.objectContaining({ type: 'error' }));
            expect(events.at(-1)).toEqual({ type: 'done' });
            expect(sharedMcpState.closeCalls).toBe(1);
        } finally {
            jest.useRealTimers();
        }
    });

    it('closes MCP when the incoming request is cancelled', async () => {
        jest.useFakeTimers();
        sharedMcpState.blockTools = true;
        const controller = new AbortController();
        try {
            const responsePromise = chat(validRequest(undefined, { signal: controller.signal }));
            for (let attempt = 0; attempt < 50 && sharedMcpState.operationSignals.length === 0; attempt += 1) {
                await Promise.resolve();
            }
            expect(sharedMcpState.operationSignals).not.toHaveLength(0);
            controller.abort();
            await jest.advanceTimersByTimeAsync(1);
            const response = await responsePromise;

            expect(response.status).toBeGreaterThanOrEqual(400);
            expect(sharedMcpState.closeCalls).toBe(1);
            expect(sharedMcpState.operationSignals[0]?.aborted).toBe(true);
        } finally {
            jest.useRealTimers();
        }
    });

    it('aborts active work and closes MCP exactly once when stream output is cancelled', async () => {
        sharedGeminiState.blockStream = true;
        const response = await chat(validRequest());
        const reader = response.body?.getReader();

        await reader?.read();
        await reader?.cancel('fixture client disconnected');

        expect(sharedGeminiState.abortSignals[0]?.aborted).toBe(true);
        expect(sharedMcpState.closeCalls).toBe(1);
    });

    it('aborts active work and closes MCP exactly once after a provider stream failure', async () => {
        sharedGeminiState.streamErrorAfterStart = true;
        const response = await chat(validRequest());

        await response.text();

        expect(sharedGeminiState.abortSignals[0]?.aborted).toBe(true);
        expect(sharedMcpState.closeCalls).toBe(1);
    });

    it('aborts the request-owned work and returns a stable 500 when MCP initialization fails before streaming', async () => {
        sharedMcpState.failCreate = true;

        const response = await chat(validRequest());

        expect(response.status).toBe(500);
        expect(await response.text()).toBe(
            JSON.stringify({ error: 'The documentation assistant could not complete this request' })
        );
        expect(sharedMcpState.closeCalls).toBe(0);
    });

    it('aborts request-owned work and closes MCP exactly once for a pre-stream orchestration exception', async () => {
        sharedMcpState.toolNames = APPROVED_READ_ONLY_TOOLS.slice(0, -1);

        const response = await chat(validRequest());

        expect(response.status).toBe(500);
        expect(sharedMcpState.initializationSignals[0]?.aborted).toBe(true);
        expect(sharedMcpState.closeCalls).toBe(1);
    });

    it('extends API-key privacy across every console method, failure, and cleanup paths', async () => {
        const methods = ['debug', 'info', 'log', 'warn', 'error'] as const;
        const spies = methods.map((method) => jest.spyOn(console, method).mockImplementation(() => undefined));
        try {
            sharedMcpState.failTools = true;
            const response = await chat(validRequest());
            await response.text();
            const calls = spies.flatMap((spy) => spy.mock.calls);

            expect(JSON.stringify(calls)).not.toContain(FIXTURE_API_KEY);
        } finally {
            spies.forEach((spy) => spy.mockRestore());
        }
    });

    it('logs one safe structured trace for an operational failure without request data or raw errors', async () => {
        const methods = ['debug', 'info', 'log', 'warn', 'error'] as const;
        const spies = methods.map((method) => jest.spyOn(console, method).mockImplementation(() => undefined));
        try {
            sharedMcpState.failTools = true;
            const response = await chat(validRequest());
            await response.text();
            const calls = spies.flatMap((spy) => spy.mock.calls);

            expect(calls.length).toBeGreaterThan(0);
            const lines = calls.map((call) =>
                call.map((entry) => (typeof entry === 'string' ? entry : JSON.stringify(entry))).join(' ')
            );
            const traceIds = lines.map((line) => line.match(/traceId["']?\s*[:=]\s*["']?([0-9a-f]{8})/i)?.[1]);
            expect(new Set(traceIds).size).toBe(1);
            expect(traceIds[0]).toMatch(/^[0-9a-f]{8}$/);
            for (const line of lines) {
                expect(line).toMatch(/stage["']?\s*[:=]/i);
                expect(line).toMatch(/error(?:Type|Name)?["']?\s*[:=]/i);
                expect(line).toMatch(/duration(?:Ms)?["']?\s*[:=]/i);
                expect(line).toMatch(/outcome["']?\s*[:=]/i);
            }
            expect(JSON.stringify(calls)).not.toMatch(
                /fixture MCP failure|How do I use fd-dialog|api-key|https:\/\/separate-mcp/i
            );
        } finally {
            spies.forEach((spy) => spy.mockRestore());
        }
    });

    it('never places the API key in URLs, prompts, logs, responses, or errors', async () => {
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const response = await chat(validRequest());
            const responseText = await response.text();
            const observed = JSON.stringify({
                urls: sharedMcpState.openedUrls,
                prompts: sharedGeminiState.prompts,
                response: responseText,
                logs: errorSpy.mock.calls
            });

            expect(observed).not.toContain(FIXTURE_API_KEY);
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('accepts optional attachments only on the final user turn and sends a validated file part to the model', async () => {
        const attachment = fakeAttachment('image/png', 32);
        const body = {
            messages: [
                { role: 'user', content: 'Earlier text question' },
                { role: 'assistant', content: 'Earlier answer' },
                { role: 'user', content: 'What does this image show?', attachments: [attachment] }
            ]
        };

        const response = await chat(validRequest(body));
        await response.text();

        expect(response.status).toBe(200);
        const messages = modelOptions().messages;
        expect(JSON.stringify(messages.slice(0, -1))).not.toContain(attachment.dataUrl);
        expect(messages.at(-1)?.content).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ type: 'text', text: 'What does this image show?' }),
                expect.objectContaining({ type: 'file', data: attachment.dataUrl, mediaType: attachment.mediaType })
            ])
        );
    });

    it.each([
        [
            'an attachment-only question',
            { messages: [{ role: 'user', content: '   ', attachments: [fakeAttachment()] }] }
        ],
        [
            'more than three attachments',
            attachmentBody([
                fakeAttachment(),
                fakeAttachment('image/jpeg'),
                fakeAttachment('image/gif'),
                fakeAttachment('application/pdf')
            ])
        ],
        [
            'files on an old user message',
            {
                messages: [
                    { role: 'user', content: 'Old question', attachments: [fakeAttachment()] },
                    { role: 'assistant', content: 'Old answer' },
                    { role: 'user', content: 'Current question' }
                ]
            }
        ],
        [
            'files on an assistant message',
            {
                messages: [
                    { role: 'user', content: 'Old question' },
                    { role: 'assistant', content: 'Old answer', attachments: [fakeAttachment()] },
                    { role: 'user', content: 'Current question' }
                ]
            }
        ]
    ])('rejects %s before MCP or model work', async (_caseName, body) => {
        const response = await chat(validRequest(body));

        expect(response.status).toBe(400);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it.each([
        ['a malformed base64 payload', replaceAttachmentDataUrl(fakeAttachment(), 'data:image/png;base64,not base64!')],
        [
            'a MIME type that is not allowed',
            { name: 'notes.txt', mediaType: 'text/plain', dataUrl: 'data:text/plain;base64,SGVsbG8=' }
        ],
        [
            'a data URL MIME type that disagrees with mediaType',
            replaceAttachmentDataUrl(fakeAttachment(), fakeAttachment('application/pdf').dataUrl)
        ],
        [
            'a file signature that disagrees with mediaType',
            replaceAttachmentDataUrl(fakeAttachment(), fakeAttachment('application/pdf').dataUrl)
        ],
        ['a path-like or empty name', { ...fakeAttachment(), name: '../secret.png' }],
        ['an empty name', { ...fakeAttachment(), name: '' }]
    ])('rejects %s before MCP or model work', async (_caseName, attachment) => {
        const response = await chat(validRequest(attachmentBody([attachment])));

        expect(response.status).toBe(400);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('accepts exactly 256 KiB of decoded deployed attachment bytes and rejects one byte over before work', async () => {
        const exact = await chat(
            validRequest(attachmentBody([fakeAttachment('image/png', DEPLOYED_ATTACHMENT_LIMIT_BYTES)]))
        );
        await exact.text();
        const callsAfterExact = sharedGeminiState.calls;
        const mcpOpenedAfterExact = sharedMcpState.openedUrls.length;
        const mcpCallsAfterExact = sharedMcpState.calls.length;

        const over = await chat(
            validRequest(attachmentBody([fakeAttachment('image/png', DEPLOYED_ATTACHMENT_LIMIT_BYTES + 1)]))
        );

        expect(exact.status).toBe(200);
        expect(over.status).toBe(413);
        expect(sharedGeminiState.calls).toBe(callsAfterExact);
        expect(sharedMcpState.openedUrls.length).toBe(mcpOpenedAfterExact);
        expect(sharedMcpState.calls.length).toBe(mcpCallsAfterExact);
    });

    it('accepts exactly 5 MiB of decoded attachment bytes only for trusted loopback Netlify Dev', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'local-google-fixture-key';
        const url = 'http://localhost:8888/api/chat';
        const exact = await chat(
            jsonRequest(url, attachmentBody([fakeAttachment('image/png', LOCAL_ATTACHMENT_LIMIT_BYTES)]))
        );
        await exact.text();
        const callsAfterExact = sharedGeminiState.calls;
        const mcpOpenedAfterExact = sharedMcpState.openedUrls.length;
        const mcpCallsAfterExact = sharedMcpState.calls.length;
        const over = await chat(
            jsonRequest(url, attachmentBody([fakeAttachment('image/png', LOCAL_ATTACHMENT_LIMIT_BYTES + 1)]))
        );

        expect(exact.status).toBe(200);
        expect(over.status).toBe(413);
        expect(sharedGeminiState.calls).toBe(callsAfterExact);
        expect(sharedMcpState.openedUrls.length).toBe(mcpOpenedAfterExact);
        expect(sharedMcpState.calls.length).toBe(mcpCallsAfterExact);
    });

    it('enforces the exact 512 KiB deployed attachment-aware JSON ceiling and rejects one byte over', async () => {
        const attachment = fakeAttachment('image/png', 16);
        const exact = await chat(validRequest(bodyWithExactJsonBytes(DEPLOYED_CHAT_BODY_LIMIT_BYTES, attachment)));
        await exact.text();
        const mcpOpenedAfterExact = sharedMcpState.openedUrls.length;
        const mcpCallsAfterExact = sharedMcpState.calls.length;
        const over = await chat(validRequest(bodyWithExactJsonBytes(DEPLOYED_CHAT_BODY_LIMIT_BYTES + 1, attachment)));

        expect(exact.status).toBe(200);
        expect(over.status).toBe(413);
        expect(sharedMcpState.openedUrls.length).toBe(mcpOpenedAfterExact);
        expect(sharedMcpState.calls.length).toBe(mcpCallsAfterExact);
    });

    it('enforces the exact 8 MiB loopback attachment-aware JSON ceiling and rejects one byte over', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'local-google-fixture-key';
        const url = 'http://127.0.0.1:8888/api/chat';
        const attachment = fakeAttachment('application/pdf', 16);
        const exact = await chat(jsonRequest(url, bodyWithExactJsonBytes(LOCAL_CHAT_BODY_LIMIT_BYTES, attachment)));
        await exact.text();
        const mcpOpenedAfterExact = sharedMcpState.openedUrls.length;
        const mcpCallsAfterExact = sharedMcpState.calls.length;
        const over = await chat(jsonRequest(url, bodyWithExactJsonBytes(LOCAL_CHAT_BODY_LIMIT_BYTES + 1, attachment)));

        expect(exact.status).toBe(200);
        expect(over.status).toBe(413);
        expect(sharedMcpState.openedUrls.length).toBe(mcpOpenedAfterExact);
        expect(sharedMcpState.calls.length).toBe(mcpCallsAfterExact);
    });

    it.each([
        { headers: { 'x-netlify-dev': 'true' } },
        { headers: { host: 'localhost:8888', 'x-forwarded-host': 'localhost:8888' } },
        { query: '?netlifyDev=true' }
    ])(
        'does not activate the local attachment limit from request-controlled values: %j',
        async ({ headers, query = '' }) => {
            const body = attachmentBody([fakeAttachment('image/png', DEPLOYED_ATTACHMENT_LIMIT_BYTES + 1)]);
            const response = await chat(
                jsonRequest(CHAT_ORIGIN + '/api/chat' + query, body, {
                    headers: { 'x-gemini-api-key': FIXTURE_API_KEY, ...headers }
                })
            );

            expect(response.status).toBe(413);
            expect(sharedMcpState.openedUrls).toEqual([]);
            expect(sharedGeminiState.calls).toBe(0);
        }
    );

    it('does not activate the local limit from a request body field', async () => {
        const response = await chat(
            validRequest({
                localAttachmentLimitBytes: LOCAL_ATTACHMENT_LIMIT_BYTES,
                ...attachmentBody([fakeAttachment('image/png', 16)])
            })
        );

        expect(response.status).toBe(400);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('keeps deployed GET at 405 and exposes the local attachment limit only in loopback Netlify Dev status', async () => {
        const deployed = await chat(new Request(CHAT_ORIGIN + '/api/chat'));
        expect(deployed.status).toBe(405);

        process.env.NETLIFY_DEV = 'true';
        const local = await chat(new Request('http://localhost:8888/api/chat'));
        const status = (await local.json()) as Record<string, unknown>;

        expect(local.status).toBe(200);
        expect(status.attachmentLimitBytes).toBe(LOCAL_ATTACHMENT_LIMIT_BYTES);
        expect(JSON.stringify(status)).not.toMatch(/google|anthropic|groq|key|api|secret|localhost:6655/i);
    });

    it.each(['google', 'anthropic'])(
        'passes validated files to the %s model provider without exposing file data to MCP',
        async (provider) => {
            const attachment = fakeAttachment('application/pdf', 24);
            const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
            let response: Response;
            try {
                if (provider === 'google') {
                    response = await chat(validRequest(attachmentBody([attachment])));
                } else {
                    process.env.NETLIFY_DEV = 'true';
                    process.env.ANTHROPIC_BASE_URL = 'http://localhost:6655/anthropic/v1';
                    process.env.ANTHROPIC_API_KEY = 'local-anthropic-fixture-key';
                    response = await chat(jsonRequest('http://localhost:8888/api/chat', attachmentBody([attachment])));
                }
                const responseText = await response.text();
                const observedMcp = JSON.stringify(sharedMcpState.calls);

                expect(response.status).toBe(200);
                expect(JSON.stringify(modelOptions().messages)).toContain(attachment.dataUrl);
                expect(observedMcp).not.toContain(attachment.dataUrl);
                expect(responseText).not.toContain(attachment.dataUrl);
                expect(JSON.stringify(logSpy.mock.calls)).not.toContain(attachment.dataUrl);
            } finally {
                logSpy.mockRestore();
            }
        }
    );

    it('rejects local Groq attachment requests safely before MCP or model work', async () => {
        process.env.NETLIFY_DEV = 'true';
        process.env.GROQ_API_KEY = 'local-groq-fixture-key';

        const response = await chat(
            jsonRequest('http://localhost:8888/api/chat', attachmentBody([fakeAttachment('image/png', 24)]))
        );
        const body = await response.text();

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(body).toMatch(/attachment/i);
        expect(body).not.toMatch(/groq|local-groq-fixture-key/i);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });

    it('rejects browser Groq attachment requests safely before MCP or model work', async () => {
        const response = await chat(
            jsonRequest(CHAT_ORIGIN + '/api/chat', attachmentBody([fakeAttachment('image/png', 24)]), {
                headers: { 'x-groq-api-key': 'groq-fixture-key' }
            })
        );
        const body = await response.text();

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(body).toMatch(/attachment/i);
        expect(body).not.toMatch(/groq|groq-fixture-key/i);
        expect(sharedMcpState.openedUrls).toEqual([]);
        expect(sharedGeminiState.calls).toBe(0);
    });
});
