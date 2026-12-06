
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateWebhookDto } from './create-webhook.dto.js';
import { Prisma } from '../../generated/prisma/client.js';

@Injectable()
export class WebhooksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateWebhookDto) {
    await this.prisma.webhookEvent.upsert({
      where: {
        eventId: dto.eventId,
      },
      create: {
        eventId: dto.eventId,
        payload: {
            eventId: dto.eventId,
            orderId: dto.orderId,
            data: (dto.data ?? {}) as Prisma.InputJsonValue,
        },
        maxAttempts: Number(process.env.MAX_ATTEMPTS ?? 5),
      },
      update: {},
    });

    return {
      message: 'Webhook accepted',
      eventId: dto.eventId,
    };
  }

  async retry(eventId: string) {
    const result = await this.prisma.webhookEvent.updateMany({
      where: {
        eventId,
        status: 'FAILED',
      },
      data: {
        status: 'PENDING',
        attemptsInCycle: 0,
        availableAt: new Date(),
        lockedBy: null,
        lockedUntil: null,
        lastError: null,
      },
    });

    if (result.count === 0) {
      throw new Error('Event not found or is not in FAILED status');
    }

    return {
      message: 'Webhook queued for manual retry',
      eventId,
    };
  }
  async findAll() {
    return this.prisma.webhookEvent.findMany({
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        attempts: {
          orderBy: {
            attemptNumber: 'asc',
          },
        },
      },
    });
  }
}
