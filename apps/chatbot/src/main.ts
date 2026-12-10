import 'reflect-metadata';

import { LOCAL_ENV_FILE } from '@fundamental-ngx/assistant-core';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { AppModule } from './app/app.module';
import { applyTrustProxy, resolvePort } from './app/nest-host';

function loadLocalEnvFile(): void {
    // Production configuration comes from the real environment only.
    if (process.env.NODE_ENV === 'production') {
        return;
    }
    const file = resolve(process.cwd(), LOCAL_ENV_FILE);
    if (existsSync(file)) {
        process.loadEnvFile(file);
    }
}

async function bootstrap(): Promise<void> {
    loadLocalEnvFile();
    // Body parsing stays off: the core reads raw bytes to enforce its own size limits.
    const app = await NestFactory.create(AppModule, { bodyParser: false });
    app.setGlobalPrefix('api');
    applyTrustProxy(app);
    app.enableShutdownHooks();
    const port = resolvePort();
    await app.listen(port);
    Logger.log(`Assistant server listening on http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();
