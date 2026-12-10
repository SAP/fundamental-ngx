import { JSON_HEADERS } from '@fundamental-ngx/assistant-core';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';

/** Matches the core's `{ "error": string }` shape so the docs UI handles Nest errors like Netlify ones. */
@Catch(HttpException)
export class JsonExceptionFilter implements ExceptionFilter {
    catch(exception: HttpException, host: ArgumentsHost): void {
        const res = host.switchToHttp().getResponse<Response>();
        const status = exception.getStatus();
        const error =
            status === HttpStatus.TOO_MANY_REQUESTS
                ? 'Too many requests. Please wait a minute and retry.'
                : exception.message;
        res.status(status).set(JSON_HEADERS).send(JSON.stringify({ error }));
    }
}
