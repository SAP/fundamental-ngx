import { type AssistantHandler, createOperationalLogger, JSON_HEADERS } from '@fundamental-ngx/assistant-core';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

export const ADAPTER_ERROR = 'The documentation assistant could not complete this request';

/** Converts an Express request (body parsing disabled) into a Web `Request` aborted on client disconnect. */
export function toWebRequest(req: ExpressRequest, res: ExpressResponse): Request {
    const controller = new AbortController();
    res.on('close', () => {
        if (!res.writableFinished) {
            controller.abort();
        }
    });

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) {
            value.forEach((item) => headers.append(name, item));
        } else if (value !== undefined) {
            headers.set(name, value);
        }
    }

    // A missing Host header must never look like localhost.
    const url = new URL(req.originalUrl, `${req.protocol}://${req.headers.host ?? 'unknown.invalid'}`);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    return new Request(url, {
        method: req.method,
        headers,
        body: hasBody ? (Readable.toWeb(req) as ReadableStream<Uint8Array>) : undefined,
        signal: controller.signal,
        duplex: 'half'
    } as RequestInit);
}

/** Streams a Web `Response` to Express, flushing each chunk as it arrives. */
export async function sendWebResponse(response: Response, res: ExpressResponse): Promise<void> {
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    if (!response.body) {
        res.end();
        return;
    }
    res.flushHeaders();
    try {
        await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), res);
    } catch {
        // Client disconnected: destroying the pipeline cancels the body, which runs the core cleanup.
    }
}

export async function forwardToHandler(
    handler: AssistantHandler,
    req: ExpressRequest,
    res: ExpressResponse,
    stage: string
): Promise<void> {
    let response: Response;
    try {
        response = await handler(toWebRequest(req, res), { remoteAddress: req.socket.remoteAddress });
    } catch (error) {
        createOperationalLogger().record(stage, error, 'failure');
        if (!res.headersSent) {
            res.status(500)
                .set(JSON_HEADERS)
                .send(JSON.stringify({ error: ADAPTER_ERROR }));
        }
        return;
    }
    await sendWebResponse(response, res);
}
