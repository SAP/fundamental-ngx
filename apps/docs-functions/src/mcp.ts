import { createMcpHandler } from '@fundamental-ngx/assistant-core';

const handler = createMcpHandler();

export default function mcp(request: Request): Promise<Response> {
    return handler(request);
}

export const config = {
    rateLimit: { windowSize: 60, windowLimit: 60, aggregateBy: ['ip', 'domain'] }
};
