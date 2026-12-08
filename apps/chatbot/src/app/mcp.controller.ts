import type { AssistantHandler } from '@fundamental-ngx/assistant-core';
import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { MCP_HANDLER } from './assistant.tokens';
import { forwardToHandler } from './web-bridge';

@Controller('mcp')
export class McpController {
    constructor(@Inject(MCP_HANDLER) private readonly _handler: AssistantHandler) {}

    @All()
    async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
        await forwardToHandler(this._handler, req, res, 'nest-mcp-adapter');
    }
}
