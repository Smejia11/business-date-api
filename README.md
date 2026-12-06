# business-date-api

**REST API that calculates business dates and hours in Colombia.**
Give it a start date in UTC and a number of business days and/or hours; it returns the resulting
date in UTC, skipping weekends, Colombian public holidays and time outside the working day.

🌐 **Live demo (Swagger UI):** [business-date-api.vercel.app](https://business-date-api.vercel.app)
· 🇪🇸 [Leer en español](README.es.md)

```bash
curl 'https://business-date-api.vercel.app/api/v1/business-date?date=2025-04-10T15:00:00Z&days=5&hours=4'
# {"date":"2025-04-21T20:00:00Z"}
```

NestJS 11 · TypeScript · Luxon · date-holidays · Swagger / OpenAPI

## Contents

- [The problem](#the-problem)
- [Business rules](#business-rules)
- [API](#api)
- [Worked examples](#worked-examples)
- [Architecture](#architecture)
- [Security and robustness](#security-and-robustness)
- [Run locally](#run-locally)

## The problem

"Answer within 2 business days" or "resolve within 8 business hours" sounds simple until you
compute it in code:

- **Colombian holidays move.** Several holidays are moved to the following Monday by law, and
  others (Holy Thursday, Good Friday, Ascension, Corpus Christi, Sacred Heart) depend on the date
  of Easter, so they change every year. A hard-coded list goes stale.
- **Time zones.** Servers and databases usually store UTC, but the working day happens in
  `America/Bogota` (UTC−5). Adding hours in UTC gives the wrong answer.
- **The working day has gaps.** Business hours stop at lunch and at the end of the day, and
  continue on the next business day.

Getting any of these wrong produces deadlines that land on a holiday or at night. This API puts
the rules in one place so every client computes the same date.

## Business rules

| Rule | Value |
|---|---|
| Time zone for the calculation | `America/Bogota` |
| Business days | Monday to Friday, excluding Colombian public holidays ([`date-holidays`](https://github.com/commenthol/date-holidays), country `CO`) |
| Working hours | 08:00–12:00 and 13:00–17:00 |
| Start outside working hours | Moved **back** to the nearest working moment: weekend, holiday or before 08:00 → 17:00 of the previous business day; after 17:00 → 17:00; lunch → 12:00 |
| Order of operations | `days` are added first, then `hours` |
| Adding `days` | Keeps the (normalized) time of day |
| Adding `hours` | Counted to the minute: skips lunch, nights and non-business days |
| Precision | Minutes; seconds and milliseconds are dropped |
| Input and output | UTC, ISO 8601 (`...Z`) |

## API

Interactive documentation (OpenAPI) at **`/api/docs`**. The root path `/` redirects there.

### `GET /api/v1/business-date`

| Query parameter | Type | Required | Description |
|---|---|---|---|
| `days` | integer, 1–30 | no | Business days to add |
| `hours` | integer, 1–24 | no | Business hours to add |
| `date` | ISO 8601 string | no | Start date in UTC (for example `2025-04-10T15:00:00Z`). Defaults to the current time |

At least one parameter is required.

**200 OK**

```json
{ "date": "2025-04-21T20:00:00Z" }
```

**400 Bad Request**: every validation error uses the same shape:

```json
{ "error": "InvalidParameters", "message": "days cannot be greater than 30" }
```

| Request | `message` |
|---|---|
| no parameters | `You must provide at least 'date' 'days' or 'hours'.` |
| `days=0` | `days must be a positive number` |
| `days=31` | `days cannot be greater than 30` |
| `hours=25` | `hours cannot be greater than 24` |
| `date=abc` | `date must be a valid ISO 8601 date string` |

## Worked examples

Responses produced by this API. Bogotá time in brackets.

| Request | Response | Why |
|---|---|---|
| `date=2025-04-10T15:00:00Z&days=5&hours=4` <br>(Thu 10:00) | `2025-04-21T20:00:00Z` <br>(Mon 15:00) | April 17 and 18, 2025 are Holy Thursday and Good Friday. Five business days land on Monday 21 at 10:00; four hours later, with the lunch break, it is 15:00 |
| `date=2025-04-17T15:00:00Z&days=1` <br>(Holy Thursday 10:00) | `2025-04-21T22:00:00Z` <br>(Mon 17:00) | A holiday is moved back to Wednesday 17:00; the next business day is Monday, after Good Friday and the weekend |
| `date=2025-09-28T23:00:00Z&days=1` <br>(Sun 18:00) | `2025-09-29T22:00:00Z` <br>(Mon 17:00) | Sunday is moved back to Friday 17:00; one business day later is Monday 17:00 |
| `date=2025-09-26T21:30:00Z&hours=1` <br>(Fri 16:30) | `2025-09-29T13:30:00Z` <br>(Mon 08:30) | 30 minutes on Friday, 30 on Monday |
| `date=2025-09-23T16:30:00Z&hours=1` <br>(Tue 11:30) | `2025-09-23T18:30:00Z` <br>(Tue 13:30) | The lunch break does not count |
| `date=2025-12-24T22:00:00Z&hours=2` <br>(Wed 17:00) | `2025-12-26T15:00:00Z` <br>(Fri 10:00) | The day has ended and December 25 is a holiday: the hours start on the 26th at 08:00 |

## Architecture

```
src/
├── main.ts                       # bootstrap: ValidationPipe, Helmet, pino, Swagger
├── app.module.ts                 # global rate limiting (ThrottlerGuard)
└── business-date/
    ├── domain/businessDay.ts     # IBusinessDateService: the contract
    ├── application/              # BusinessDateService: business rules (Luxon + date-holidays)
    └── infrastructure/           # controller, DTO, Nest module, response type
```

The controller depends on the abstract `IBusinessDateService`. The Nest module binds it to
`BusinessDateService`, so the rules can be tested or replaced without touching the HTTP layer.

## Security and robustness

- **Input validation** with `class-validator` and a global `ValidationPipe`: types are converted,
  limits are enforced (`days` ≤ 30, `hours` ≤ 24) and unknown query parameters are removed.
- **Uniform errors**: validation errors are returned as `InvalidParameters` with a readable message.
- **Rate limiting** with `@nestjs/throttler`: 50 requests per minute (`X-RateLimit-*` headers).
- **Security headers** with Helmet, including a Content Security Policy that only allows the
  Swagger UI assets it needs.
- **Structured HTTP logs** with `pino-http`.

## Run locally

Requirements: Node.js 20+ and pnpm.

```bash
pnpm install
pnpm run start:dev        # http://localhost:3000 → Swagger UI
pnpm test                 # unit tests (Jest)
pnpm run test:e2e         # HTTP tests against the app (Supertest)
pnpm run build && pnpm run start:prod
```

The port can be changed with the `PORT` environment variable. The app is deployed to Vercel
with `vercel.json`.

