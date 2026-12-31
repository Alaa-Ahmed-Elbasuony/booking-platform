# Booking Platform

Football court booking: owners list courts, players book time slots.

**Stack:** Node.js, Express, TypeScript, PostgreSQL, Prisma, Vitest, Docker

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

`npm test` uses its own `booking_test` database. On Windows, if Vitest says it
"failed to find the runner", open the folder with a capital drive letter (`cd C:\...`).

## API

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/refresh` | Refresh cookie |
| POST | `/api/auth/logout` | Refresh cookie |
| GET | `/api/auth/me` | Logged in |
| GET | `/api/admin/users` | Admin |

Make a registered user an admin with `npm run make-admin -- someone@example.com`.
