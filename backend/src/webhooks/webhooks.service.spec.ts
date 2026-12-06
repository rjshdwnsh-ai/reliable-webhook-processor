import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebhooksService } from './webhooks.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('WebhooksService', () => {
  const prismaMock = {
    webhookEvent: {
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
  };

  let service: WebhooksService;

  beforeEach(() => {
    vi.clearAllMocks();

    service = new WebhooksService(
      prismaMock as unknown as PrismaService,
    );

    process.env.MAX_ATTEMPTS = '5';
  });

  describe('create', () => {
    it('should create a webhook using eventId and preserve the first payload on duplicates', async () => {
      prismaMock.webhookEvent.upsert.mockResolvedValue({});

      const dto = {
        eventId: 'event-001',
        orderId: 'order-001',
        data: { simulate: 'ok' },
      };

      const result = await service.create(dto);

      expect(prismaMock.webhookEvent.upsert).toHaveBeenCalledWith({
        where: {
          eventId: 'event-001',
        },
        create: {
          eventId: 'event-001',
          orderId: undefined,
          payload: {
            eventId: 'event-001',
            orderId: 'order-001',
            data: { simulate: 'ok' },
          },
          maxAttempts: 5,
        },
        update: {},
      });

      expect(result).toEqual({
        message: 'Webhook accepted',
        eventId: 'event-001',
      });
    });
  });

  describe('retry', () => {
    it('should retry only FAILED events and reset the current retry cycle', async () => {
      prismaMock.webhookEvent.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.retry('event-002');

      expect(prismaMock.webhookEvent.updateMany).toHaveBeenCalledWith({
        where: {
          eventId: 'event-002',
          status: 'FAILED',
        },
        data: {
          status: 'PENDING',
          attemptsInCycle: 0,
          availableAt: expect.any(Date),
          lockedBy: null,
          lockedUntil: null,
          lastError: null,
        },
      });

      expect(result).toEqual({
        message: 'Webhook queued for manual retry',
        eventId: 'event-002',
      });
    });

    it('should throw an error when the event is not eligible for retry', async () => {
      prismaMock.webhookEvent.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.retry('event-003')).rejects.toThrow(
        'Event not found or is not in FAILED status',
      );
    });
  });
});
