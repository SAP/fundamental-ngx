import type { AssistantHandler } from '@fundamental-ngx/assistant-core';
import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { CHAT_HANDLER } from './assistant.tokens';
import { forwardToHandler } from './web-bridge';

@Controller('chat')
export class ChatController {
    constructor(@Inject(CHAT_HANDLER) private readonly _handler: AssistantHandler) {}

    /** All methods reach the core so it returns the same 405/415/401… responses as the Netlify Function. */
    @All()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
        await forwardToHandler(this._handler, req, res, 'nest-chat-adapter');
    }
}
