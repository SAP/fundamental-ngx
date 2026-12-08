/** Per-request facts only the hosting server knows (e.g. the socket address). */
export interface AssistantRequestContext {
    remoteAddress?: string;
}

/** What differs between the Netlify Functions and the Nest server. */
export interface AssistantHost {
    /** True only for trusted local development; enables credentials from {@link LOCAL_ENV_FILE}. */
    isLocalDevelopment(request: Request, context: AssistantRequestContext): boolean;
    /** MCP endpoint the chat handler calls when `MCP_SERVER_URL` is not set. */
    defaultMcpUrl(request: Request): string;
}

export type AssistantHandler = (request: Request, context?: AssistantRequestContext) => Promise<Response>;

/** Workspace-relative path of the local provider/backend configuration file. */
export const LOCAL_ENV_FILE = 'apps/chatbot/.env.local';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalhostRequest(request: Request): boolean {
    try {
        return LOCAL_HOSTNAMES.has(new URL(request.url).hostname);
    } catch {
        return false;
    }
}
