import { type AssistantHost, isLocalhostRequest } from '@fundamental-ngx/assistant-core';
import type { INestApplication } from '@nestjs/common';

export const DEFAULT_PORT = 3333;

const MAXIMUM_TRUST_PROXY_HOPS = 5;
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopbackAddress(address: string | undefined): boolean {
    return address !== undefined && LOOPBACK_ADDRESSES.has(address);
}

export function resolvePort(): number {
    const port = Number(process.env.PORT);
    return Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT;
}

/**
 * Number of reverse proxies in front of this server whose `X-Forwarded-For` entries can be trusted (default 0).
 * Without it every request behind a proxy (e.g. the Cloud Foundry router) shares the proxy's IP, so the per-IP rate
 * limits would be shared by all users. Anything other than a whole number from 0 to 5 is ignored.
 */
export function resolveTrustProxyHops(env: Record<string, string | undefined> = process.env): number {
    const value = env.TRUST_PROXY_HOPS?.trim();
    const hops = Number(value);
    return value && Number.isInteger(hops) && hops >= 0 && hops <= MAXIMUM_TRUST_PROXY_HOPS ? hops : 0;
}

export function applyTrustProxy(app: INestApplication): void {
    const hops = resolveTrustProxyHops();
    if (hops > 0) {
        app.getHttpAdapter().getInstance().set('trust proxy', hops);
    }
}

export const nestHost: AssistantHost = {
    // Local credentials need all three: not production, a loopback socket and a localhost-addressed request.
    isLocalDevelopment: (request, context) =>
        process.env.NODE_ENV !== 'production' &&
        isLoopbackAddress(context.remoteAddress) &&
        isLocalhostRequest(request),
    defaultMcpUrl: () => `http://127.0.0.1:${resolvePort()}/api/mcp`
};
