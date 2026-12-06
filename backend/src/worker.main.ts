import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './workers/worker.module.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);

  app.enableShutdownHooks();

  console.log('Worker application started successfully');
}

bootstrap();