
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

interface ClaimedEvent {
  id: string;
  event_id: string;
  payload: unknown;
  total_attempts: number;
  attempts_in_cycle: number;
  max_attempts: number;
}

@Injectable()
export class WorkerService implements OnModuleInit {

    onModuleInit(): void {
        void this.startPolling();
    }
    private readonly logger = new Logger(WorkerService.name);
    private readonly workerId = randomUUID();

    constructor(private readonly prisma: PrismaService) {}

    private async renewLease(eventId: string): Promise<boolean> {
        const result = await this.prisma.$executeRaw`
            UPDATE webhook_events
            SET
            locked_until = NOW() + INTERVAL '30 seconds',
            updated_at = NOW()
            WHERE
            event_id = ${eventId}
            AND locked_by = ${this.workerId}
            AND status = 'PROCESSING'
            AND locked_until > NOW()
        `;

        return result === 1;
    }

    private startLeaseHeartbeat(eventId: string): () => void {
        let stopped = false;

        const timer = setInterval(() => {
            if (stopped) return;

            void this.renewLease(eventId)
                .then((renewed) => {
                    if (!renewed && !stopped) {
                        this.logger.warn(
                            `Lease lost for event: ${eventId}`,
                        );
                    }
                })
                .catch((error) => {
                    if (!stopped) {
                        this.logger.error(
                            `Lease renewal failed: ${eventId}`,
                            error instanceof Error
                                ? error.stack
                                : String(error),
                        );
                    }
                });
        }, 10000);

        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }

    async claimOneEvent(): Promise<ClaimedEvent | null> {
        const events = await this.prisma.$queryRaw<ClaimedEvent[]>`
            WITH candidate AS (
            SELECT id
            FROM webhook_events
            WHERE
                (
                status IN ('PENDING', 'RETRYING')
                AND available_at <= NOW()
                AND attempts_in_cycle < max_attempts
                )
                OR (
                status = 'PROCESSING'
                AND locked_until < NOW()
                AND attempts_in_cycle < max_attempts
                )
            ORDER BY available_at ASC, created_at ASC
            FOR UPDATE SKIP LOCKED
            LIMIT 1
            ),
            claimed AS (
            UPDATE webhook_events AS event
            SET
                status = 'PROCESSING',
                locked_by = ${this.workerId},
                locked_until = NOW() + INTERVAL '30 seconds',
                total_attempts = event.total_attempts + 1,
                attempts_in_cycle = event.attempts_in_cycle + 1,
                updated_at = NOW()
            FROM candidate
            WHERE event.id = candidate.id
            RETURNING
                event.id,
                event.event_id,
                event.payload,
                event.total_attempts,
                event.attempts_in_cycle,
                event.max_attempts,
                event.locked_by
            ),
            recovered_attempt AS (
                UPDATE webhook_attempts AS old_attempt
                SET
                    finished_at = NOW(),
                    result = 'FAILURE',
                    error = 'Worker lease expired; attempt recovered'
                FROM claimed
                WHERE
                    old_attempt.event_id = claimed.event_id
                    AND old_attempt.attempt_number = claimed.total_attempts - 1
                    AND old_attempt.finished_at IS NULL
                RETURNING old_attempt.id
            ),
            attempt_created AS (
            INSERT INTO webhook_attempts (
                id,
                event_id,
                attempt_number,
                worker_id,
                started_at
            )
            SELECT
                gen_random_uuid(),
                event_id,
                total_attempts,
                locked_by,
                NOW()
            FROM claimed
            RETURNING id
            )
            SELECT
            id,
            event_id,
            payload,
            total_attempts,
            attempts_in_cycle,
            max_attempts
            FROM claimed
        `;

        return events[0] ?? null;
    }

    async recoverExhaustedEvents(): Promise<void> {
        await this.prisma.$executeRaw`
            WITH expired AS (
            UPDATE webhook_events
            SET
                status = 'FAILED',
                locked_by = NULL,
                locked_until = NULL,
                last_error = 'Worker lease expired after maximum attempts',
                updated_at = NOW()
            WHERE
                status = 'PROCESSING'
                AND locked_until <= NOW()
                AND attempts_in_cycle >= max_attempts
            RETURNING event_id
            )
            UPDATE webhook_attempts AS attempt
            SET
            finished_at = NOW(),
            result = 'FAILURE',
            error = 'Worker lease expired after maximum attempts'
            FROM expired
            WHERE
            attempt.event_id = expired.event_id
            AND attempt.finished_at IS NULL
        `;
    }


    async processOneEvent(): Promise<void> {
        const event = await this.claimOneEvent();

        if (!event) {
            return;
        }

        this.logger.log(`Processing event: ${event.event_id}`);

        const stopHeartbeat = this.startLeaseHeartbeat(event.event_id);

        try {
            const payload = event.payload as {
            orderId: string;
            data?: {
                simulate?: string;
            };
            };

            const orderId = payload.orderId;
            const simulation = payload.data?.simulate ?? 'ok';

            if (simulation === 'always_fail') {
            throw new Error('Simulated permanent failure');
            }

            if (simulation.startsWith('fail_then_succeed:')) {
            const failCount = Number(simulation.split(':')[1]);

            if (
                !Number.isInteger(failCount) ||
                failCount < 0
            ) {
                throw new Error('Invalid fail_then_succeed value');
            }

            if (event.attempts_in_cycle <= failCount) {
                throw new Error('Simulated temporary failure');
            }
            }

            if (simulation.startsWith('slow:')) {
            const duration = Number(simulation.split(':')[1]);

            if (!Number.isFinite(duration) || duration < 0) {
                throw new Error('Invalid slow duration');
            }

            await new Promise(resolve =>
                setTimeout(resolve, duration * 1000),
            );
            }

            const completed = await this.prisma.$transaction(async (tx) => {
                const updated = await tx.webhookEvent.updateMany({
                    where: {
                        id: event.id,
                        lockedBy: this.workerId,
                        status: 'PROCESSING',
                        lockedUntil: { gt: new Date() },
                    },
                    data: {
                        status: 'COMPLETED',
                        lockedBy: null,
                        lockedUntil: null,
                        lastError: null,
                    },
                });

                // Stop if this worker no longer owns the event.
                if (updated.count !== 1) {
                    return false;
                }

                await tx.processedOrder.upsert({
                    where: { eventId: event.event_id },
                    create: {
                    eventId: event.event_id,
                    orderId,
                    },
                    update: {},
                });

                await tx.webhookAttempt.update({
                    where: {
                    eventId_attemptNumber: {
                        eventId: event.event_id,
                        attemptNumber: event.total_attempts,
                    },
                    },
                    data: {
                    finishedAt: new Date(),
                    result: 'SUCCESS',
                    },
                });

                return true;
            });

            if (completed) {
                this.logger.log(`Event completed: ${event.event_id}`);
            } else {
                this.logger.warn(`Lease lost for event: ${event.event_id}`);
            }
        } catch (error) {
            const errorMessage =
                error instanceof Error ? error.message : String(error);

            const isPermanentlyFailed =
                event.attempts_in_cycle >= event.max_attempts;

            // Exponential backoff: 2s, 4s, 8s, 16s...
            const delayMs = Math.min(
                2000 * Math.pow(2, event.attempts_in_cycle - 1),
                30000,
            );

            const nextStatus = isPermanentlyFailed
                ? 'FAILED'
                : 'RETRYING';

            await this.prisma.$transaction(async (tx) => {
                const updated = await this.prisma.$executeRaw`
                UPDATE webhook_events
                SET
                    status = ${nextStatus}::"WebhookStatus",
                    available_at = NOW() + (${delayMs} * INTERVAL '1 millisecond'),
                    locked_by = NULL,
                    locked_until = NULL,
                    last_error = ${errorMessage},
                    updated_at = NOW()
                WHERE
                    id = ${event.id}::uuid
                    AND locked_by = ${this.workerId}
                    AND status = 'PROCESSING'
                    AND locked_until > NOW()
                `;

                if (updated === 1) {
                    await this.prisma.$executeRaw`
                        UPDATE webhook_attempts
                        SET
                            finished_at = NOW(),
                            result = 'FAILURE',
                            error = ${errorMessage}
                        WHERE
                            event_id = ${event.event_id}
                            AND attempt_number = ${event.total_attempts}
                            AND finished_at IS NULL
                    `;
                }
            });

            this.logger.error(
                `Event ${event.event_id}: ${nextStatus} - ${errorMessage}`,
            );
        } finally {
            stopHeartbeat();
        }
    }


    async startPolling(): Promise<void> {
        this.logger.log(`Worker started: ${this.workerId}`);

        while (true) {
            try {
                await this.recoverExhaustedEvents();
                await this.processOneEvent();
            } catch (error) {
                this.logger.error(
                    'Worker polling error',
                    error instanceof Error ? error.stack : String(error),
                );
            }

            // Wait briefly when there is no event to process.
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }

}
