import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WorkersModule } from './workers.module.js';

@Module({
  imports: [PrismaModule, WorkersModule],
})
export class WorkerModule {}