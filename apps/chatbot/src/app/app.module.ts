import { createChatHandler, createMcpHandler } from '@fundamental-ngx/assistant-core';
import { type ExecutionContext, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';

import { CHAT_HANDLER, MCP_HANDLER } from './assistant.tokens';
import { ChatController } from './chat.controller';
import { HealthController } from './health.controller';
import { JsonExceptionFilter } from './json-exception.filter';
import { McpController } from './mcp.controller';
import { isLoopbackAddress, nestHost } from './nest-host';

/** The chat handler's own MCP calls (loopback, addressed to 127.0.0.1) must not consume the public MCP budget. */
export function isInternalMcpCall(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    return (
        req.path === '/api/mcp' &&
        isLoopbackAddress(req.socket.remoteAddress) &&
        (req.headers.host ?? '').startsWith('127.0.0.1:')
    );
}

@Module({
    imports: [
        ThrottlerModule.forRoot({
            throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
            skipIf: isInternalMcpCall
        })
    ],
    controllers: [ChatController, McpController, HealthController],
    providers: [
        { provide: CHAT_HANDLER, useFactory: () => createChatHandler(nestHost) },
        { provide: MCP_HANDLER, useFactory: () => createMcpHandler() },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: JsonExceptionFilter }
    ]
})
export class AppModule {}
