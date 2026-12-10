import { createChatHandler, isLocalhostRequest } from '@fundamental-ngx/assistant-core';

export {
    answerMentionsSelector,
    API_KEY_HEADER,
    GROQ_API_KEY_HEADER,
    type ChatAttachment,
    type ChatAttachmentMediaType,
    type ChatErrorResponse,
    type ChatEvent,
    type ChatMessage,
    type ChatRequest,
    type ChatSource
} from '@fundamental-ngx/assistant-core';

const handler = createChatHandler({
    // Local credentials are only trusted under `netlify dev` for a request addressed to localhost.
    isLocalDevelopment: (request) => process.env.NETLIFY_DEV === 'true' && isLocalhostRequest(request),
    defaultMcpUrl: (request) => new URL('/api/mcp', request.url).toString()
});

export default function chat(request: Request): Promise<Response> {
    return handler(request);
}

export const config = {
    rateLimit: { windowSize: 60, windowLimit: 10, aggregateBy: ['ip', 'domain'] }
};
