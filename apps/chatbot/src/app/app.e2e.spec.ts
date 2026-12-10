import 'reflect-metadata';

import type { AssistantHandler } from '@fundamental-ngx/assistant-core';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import supertest from 'supertest';

import { AppModule } from './app.module';
import { CHAT_HANDLER } from './assistant.tokens';
import { applyTrustProxy } from './nest-host';

const PUBLIC_HOST = 'assistant.example.test';

async function createApp(chatHandler?: AssistantHandler): Promise<INestApplication> {
    let builder = Test.createTestingModule({ imports: [AppModule] });
    if (chatHandler) {
        builder = builder.overrideProvider(CHAT_HANDLER).useValue(chatHandler);
    }
    const moduleRef = await builder.compile();
    const app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    app.setGlobalPrefix('api');
    applyTrustProxy(app);
    await app.init();
    return app;
}

async function listen(app: INestApplication): Promise<number> {
    const server = app.getHttpServer() as Server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return (server.address() as AddressInfo).port;
}

function ndjson(events: unknown[]): Response {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
        async start(controller) {
            for (const event of events) {
                controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
                await new Promise((resolve) => setTimeout(resolve, 5));
            }
            controller.close();
        }
    });
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
}

describe('chatbot Nest server', () => {
    let app: INestApplication | undefined;

    afterEach(async () => {
        await app?.close();
        app = undefined;
    });

    it('reports health', async () => {
        app = await createApp();
        await supertest(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
    });

    it('serves the real MCP catalog over /api/mcp', async () => {
        app = await createApp();
        const response = await supertest(app.getHttpServer())
            .post('/api/mcp')
            .set('content-type', 'application/json')
            .set('accept', 'application/json, text/event-stream')
            .send({
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } }
            })
            .expect(200);
        expect(response.body.result.serverInfo.name).toBe('fundamental-ngx');
        expect(response.headers['cache-control']).toBe('no-store');
    });

    it('streams NDJSON chat events in order', async () => {
        const events = [
            { type: 'meta', catalogVersion: 'test' },
            { type: 'text-delta', text: 'Use fd-dialog.' },
            { type: 'done' }
        ];
        app = await createApp(async () => ndjson(events));
        const response = await supertest(app.getHttpServer())
            .post('/api/chat')
            .set('content-type', 'application/json')
            .send({ messages: [{ role: 'user', content: 'dialog?' }] })
            .expect(200);
        expect(response.headers['content-type']).toContain('application/x-ndjson');
        expect(
            response.text
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line))
        ).toEqual(events);
    });

    it('passes the raw body, URL and socket address to the handler', async () => {
        let seen: { body: string; remoteAddress?: string; url: string } | undefined;
        app = await createApp(async (request, context) => {
            seen = { body: await request.text(), remoteAddress: context?.remoteAddress, url: request.url };
            return new Response('{}', { headers: { 'content-type': 'application/json' } });
        });
        await supertest(app.getHttpServer())
            .post('/api/chat')
            .set('host', PUBLIC_HOST)
            .set('content-type', 'application/json')
            .send('{"messages":[]}')
            .expect(200);
        expect(seen?.body).toBe('{"messages":[]}');
        expect(seen?.url).toBe(`http://${PUBLIC_HOST}/api/chat`);
        expect(seen?.remoteAddress).toMatch(/127\.0\.0\.1|::1/);
    });

    it('returns a generic 500 when the handler throws', async () => {
        app = await createApp(async () => {
            throw new Error('secret detail');
        });
        const response = await supertest(app.getHttpServer()).post('/api/chat').send({}).expect(500);
        expect(response.body).toEqual({ error: 'The documentation assistant could not complete this request' });
    });

    it('requires an API key for a non-local request', async () => {
        app = await createApp();
        const response = await supertest(app.getHttpServer())
            .post('/api/chat')
            .set('host', PUBLIC_HOST)
            .set('content-type', 'application/json')
            .send({ messages: [{ role: 'user', content: 'dialog?' }] })
            .expect(401);
        expect(response.body.error).toContain('x-gemini-api-key');
    });

    it('rejects an oversized body with 413 before reading it', async () => {
        app = await createApp();
        const port = await listen(app);

        // Declare a 600 KB body but send only a few bytes: the 413 must come from the declared length.
        const status = await new Promise<number | undefined>((resolve, reject) => {
            const req = httpRequest(
                {
                    host: '127.0.0.1',
                    port,
                    path: '/api/chat',
                    method: 'POST',
                    headers: {
                        host: PUBLIC_HOST,
                        'content-type': 'application/json',
                        'content-length': String(600 * 1024),
                        'x-gemini-api-key': 'fixture-key-never-use'
                    }
                },
                (res) => {
                    res.resume();
                    resolve(res.statusCode);
                    req.destroy();
                }
            );
            req.on('error', reject);
            req.write('{"messages":');
        });
        expect(status).toBe(413);
    });

    it('rate-limits /api/chat to 10 requests per minute with a JSON error', async () => {
        app = await createApp();
        const server = app.getHttpServer();
        for (let i = 0; i < 10; i++) {
            await supertest(server).post('/api/chat').set('host', PUBLIC_HOST).send({}).expect(401);
        }
        const response = await supertest(server).post('/api/chat').set('host', PUBLIC_HOST).send({}).expect(429);
        expect(typeof response.body.error).toBe('string');
    });

    describe('behind a reverse proxy', () => {
        const chatAs = (server: Server, clientIp: string): supertest.Test =>
            supertest(server).post('/api/chat').set('host', PUBLIC_HOST).set('x-forwarded-for', clientIp).send({});

        afterEach(() => {
            delete process.env.TRUST_PROXY_HOPS;
        });

        it('counts each client IP separately when TRUST_PROXY_HOPS is set', async () => {
            process.env.TRUST_PROXY_HOPS = '1';
            app = await createApp();
            const server = app.getHttpServer();
            for (let i = 0; i < 10; i++) {
                await chatAs(server, '198.51.100.1').expect(401);
            }

            await chatAs(server, '198.51.100.1').expect(429);
            await chatAs(server, '198.51.100.2').expect(401);
        });

        it('ignores X-Forwarded-For unless a proxy is explicitly trusted', async () => {
            app = await createApp();
            const server = app.getHttpServer();
            for (let i = 0; i < 10; i++) {
                await chatAs(server, '198.51.100.1').expect(401);
            }

            await chatAs(server, '198.51.100.2').expect(429);
        });
    });

    it('cancels the core stream when the client disconnects', async () => {
        let cancelled = false;
        app = await createApp(
            async () =>
                new Response(
                    new ReadableStream<Uint8Array>({
                        start(controller) {
                            controller.enqueue(new TextEncoder().encode('{"type":"status","message":"…"}\n'));
                        },
                        cancel() {
                            cancelled = true;
                        }
                    }),
                    { headers: { 'content-type': 'application/x-ndjson' } }
                )
        );
        const port = await listen(app);

        await new Promise<void>((resolve) => {
            const req = httpRequest(
                {
                    host: '127.0.0.1',
                    port,
                    path: '/api/chat',
                    method: 'POST',
                    headers: { 'content-type': 'application/json' }
                },
                (res) => {
                    res.once('data', () => {
                        req.destroy();
                        resolve();
                    });
                }
            );
            req.end('{}');
        });

        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(cancelled).toBe(true);
    });
});
