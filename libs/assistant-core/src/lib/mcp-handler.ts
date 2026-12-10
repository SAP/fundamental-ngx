import type { AssistantHandler } from './host';
import { isJsonRequest, jsonError, readLimitedBody } from './http';
import { createOperationalLogger } from './operational-logger';

const MAXIMUM_MCP_BODY_BYTES = 64 * 1024;
type McpFetchHandler = (request: Request) => Promise<Response>;
let handlerPromise: Promise<McpFetchHandler> | undefined;

export function createMcpHandler(): AssistantHandler {
    return (request) => handleMcp(request);
}

async function handleMcp(request: Request): Promise<Response> {
    const logger = createOperationalLogger();
    if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonError(405, 'Method not allowed', { allow: 'GET, POST' });
    }

    if (request.method === 'POST') {
        if (!isJsonRequest(request)) {
            return jsonError(415, 'Content-Type must be application/json');
        }

        const body = await readLimitedBody(request.clone(), MAXIMUM_MCP_BODY_BYTES);
        if (body === null) {
            return jsonError(413, 'Request body is too large');
        }

        try {
            JSON.parse(new TextDecoder().decode(body));
        } catch {
            return jsonError(400, 'Request body must contain valid JSON');
        }
    }

    let handler: McpFetchHandler;
    try {
        handler = await loadHandler();
    } catch (error) {
        logger.record('mcp-adapter-load', error, 'failure');
        return jsonError(500, 'The MCP request could not be completed');
    }

    try {
        const response = await handler(request);
        const headers = new Headers(response.headers);
        headers.set('cache-control', 'no-store');
        headers.set('x-content-type-options', 'nosniff');
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
        logger.record('mcp-request', error, 'failure');
        return jsonError(500, 'The MCP request could not be completed');
    }
}

function loadHandler(): Promise<McpFetchHandler> {
    return (handlerPromise ??= Promise.resolve().then(() => {
        // eslint-disable-next-line @nx/enforce-module-boundaries -- This handler is the intentional HTTP adapter for the shared MCP server.
        const { createMcpFetchHandler } = require('@fundamental-ngx/mcp-server/web') as {
            createMcpFetchHandler: () => McpFetchHandler;
        };
        return createMcpFetchHandler();
    }));
}
