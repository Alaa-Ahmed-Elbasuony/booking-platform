# Booking Platform

Football court booking: owners list courts, players book time slots.

**Backend:** Node.js, Express, TypeScript, PostgreSQL, Prisma

**Frontend:** React, TypeScript, React Query, React Router, Tailwind CSS

**Testing:** Vitest, Playwright, Docker

Needs Node.js 26 or newer (for `Temporal`) and Docker.

## Run it

```bash
docker compose up -d --wait
cd server
npm install
cp .env.example .env      # then fill in JWT_SECRET
npx prisma generate
npm run db:migrate
npm run dev               # http://localhost:4000/health
```

In a second terminal:

```bash
cd web
npm install
npm run dev               # http://localhost:5173
```

## Test it

| Command | Where | Checks |
| --- | --- | --- |
| `npm test` | `server` | API and database rules, on a real PostgreSQL |
| `npm test` | `web` | Session refresh, dates and prices |
| `npm run test:e2e` | `web` | Full journeys in a browser (Microsoft Edge) |

Tests use their own databases, `booking_test` and `booking_e2e`. On Windows, if Vitest says it
"failed to find the runner", open the folder with a capital drive letter (`cd C:\...`).

## Deploy it

The `Dockerfile` builds one image that serves the React app and the API.
`render.yaml` describes it for [Render](https://render.com), with the database
on [Neon](https://neon.com). Pushes to `main` deploy after CI passes.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL. On Neon use the direct string, without `-pooler`: it also runs migrations |
| `JWT_SECRET` | At least 32 random characters |
| `TRUST_PROXY` | Number of proxies in front of the app, used to find a visitor's real IP |
| `SEED_DEMO` | `true` adds public demo accounts and courts |

## API

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/refresh` | Refresh cookie |
| POST | `/api/auth/logout` | Refresh cookie |
| GET | `/api/auth/me` | Logged in |
| GET | `/api/admin/users` | Admin |
| GET | `/api/courts?city=&page=` | Public |
| GET | `/api/courts/:id` | Public |
| GET | `/api/courts/:id/slots?date=YYYY-MM-DD` | Public |
| GET | `/api/courts/mine` | Owner |
| POST | `/api/courts` | Owner |
| PATCH | `/api/courts/:id` | This court's owner |
| GET | `/api/courts/:id/bookings?date=YYYY-MM-DD` | This court's owner |
| POST | `/api/bookings` | Player |
| GET | `/api/bookings` | Player |
| POST | `/api/bookings/:id/cancel` | The player who booked, or the court's owner |

Prices are in piastres. `opensAt` and `closesAt` are minutes after midnight in
Cairo, and `closesAt` passes 1440 for courts that close after midnight.

Make a registered user an admin with `npm run make-admin -- someone@example.com`.
