import { type AssistantHost, isLocalhostRequest } from '@fundamental-ngx/assistant-core';

export const DEFAULT_PORT = 3333;

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopbackAddress(address: string | undefined): boolean {
    return address !== undefined && LOOPBACK_ADDRESSES.has(address);
}

export function resolvePort(): number {
    const port = Number(process.env.PORT);
    return Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT;
}

export const nestHost: AssistantHost = {
    // Local credentials need all three: not production, a loopback socket and a localhost-addressed request.
    isLocalDevelopment: (request, context) =>
        process.env.NODE_ENV !== 'production' &&
        isLoopbackAddress(context.remoteAddress) &&
        isLocalhostRequest(request),
    defaultMcpUrl: () => `http://127.0.0.1:${resolvePort()}/api/mcp`
};
