# Reliable Webhook Processor

A reliable, asynchronous webhook processing system built with NestJS, TypeScript, PostgreSQL, Prisma, Next.js and Docker Compose.

The system accepts webhook events, persists them before acknowledging requests, and processes them asynchronously using multiple independent workers.

## Features

- Webhook ingestion with HTTP 202 Accepted.
- Duplicate event protection using a unique event ID.
- First payload is preserved when duplicate events arrive.
- Asynchronous processing using multiple worker containers.
- PostgreSQL-backed event queue.
- Concurrent event claiming using PostgreSQL row locking and SKIP LOCKED.
- Configurable retry attempts with exponential backoff.
- Permanent failure handling after maximum attempts.
- Worker lease and heartbeat mechanism.
- Recovery of events when a worker crashes.
- Manual retry of failed events.
- Attempt history with worker ID, result, timestamps and errors.
- Next.js operations dashboard.
- Docker Compose setup with two independent workers.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | NestJS, TypeScript |
| Frontend | Next.js, React, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Queue | PostgreSQL-backed queue |
| Containerization | Docker, Docker Compose |
| Testing | Vitest |

## Architecture

```text
                 Webhook Client
                       |
                       v
                NestJS API
                 POST /webhooks
                       |
                       v
                  PostgreSQL
                (Webhook Events)
                       |
             +---------+---------+
             |                   |
             v                   v
          Worker 1            Worker 2
             |                   |
             +---------+---------+
                       |
                       v
                Process Event
                       |
              +--------+--------+
              |                 |
              v                 v
           Success            Failure
              |                 |
              v                 v
       Processed Orders     Retry / Failed
              |
              v
          PostgreSQL
              |
              v
       Next.js Dashboard
```
## Getting Started

### Prerequisites
- Docker Engine
- Docker Compose
- Git

### 1. Clone the repository

```bash
git clone https://github.com/rjshdwnsh-ai/reliable-webhook-processor.git
cd reliable-webhook-processor
```

### 2. Start the application

```bash
docker compose up --build -d
```

Docker Compose starts PostgreSQL, runs database migrations, and launches the NestJS API, two independent workers, and the Next.js frontend.

### 3. Access the application

| Service | URL |
|---|---|
| Frontend Dashboard | http://localhost:3001 |
| Backend API | http://localhost:3000 |
| PostgreSQL | localhost:5433 |

## API Endpoints

### Create Webhook

**POST** `/webhooks`

Example request:

```json
{
  "eventId": "event_001",
  "orderId": "order_001",
  "data": {
    "simulate": "ok"
  }
}
```

Returns HTTP `202 Accepted`. Duplicate event IDs are handled without replacing the original payload.

### Get Webhook Events

**GET** `/webhooks`

Returns webhook events, processing status, and attempt history.

### Manually Retry Failed Event

**POST** `/webhooks/:eventId/retry`

Only failed events can be manually retried. The retry cycle resets, while lifetime attempt history is preserved.

## Simulation Scenarios

The `data.simulate` field supports:

- `ok` — successful processing.
- `fail_then_succeed:N` — fail N times, then succeed.
- `always_fail` — always fail until the retry limit is reached.
- `slow:N` — simulate processing for N seconds.

## Reliability and Design Decisions

- A unique database constraint on `eventId` prevents duplicate event records.
- Upsert preserves the first payload for duplicate deliveries.
- PostgreSQL transactions and `FOR UPDATE SKIP LOCKED` coordinate concurrent workers.
- Worker leases and heartbeats allow recovery after worker crashes.
- Retry attempts use exponential backoff.
- A unique constraint on the processed event prevents duplicate processed-order records.
- Manual retries preserve lifetime attempt history.

## Running Tests

From the backend directory:

```bash
npm install
npm test
npm run build
```

The unit tests use mocked Prisma operations. Runtime retry and worker crash recovery scenarios were also tested using Docker Compose.

## Useful Docker Commands

```bash
# Start all services
docker compose up -d

# Check service status
docker compose ps

# View all service logs
docker compose logs -f

# View worker logs
docker compose logs -f worker-1 worker-2

# Stop services
docker compose down
```

To remove the database volume as well, use `docker compose down -v`. This permanently deletes the stored Docker database data.

## Testing Performed

The following scenarios were manually tested:

- Webhook creation and duplicate delivery.
- Retry followed by successful processing.
- Permanent failure after the configured maximum attempts.
- Processing across two independent workers.
- Worker termination during processing and recovery by another worker after lease expiry.
- Verification that only one processed-order record was created after recovery.

Automated unit tests cover webhook creation, duplicate-safe upsert behavior, and manual retry eligibility.

## Limitations and Future Improvements

- Authentication and authorization are not included.
- PostgreSQL is used as the job queue instead of a dedicated message broker.
- Production monitoring and alerting are not included.
- Additional automated integration, concurrency, and load tests would improve coverage.
- External side effects should use their own idempotency mechanisms.

## License

Created as a technical assessment project.
