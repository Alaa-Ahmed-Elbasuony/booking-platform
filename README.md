# Booking Platform

Football court booking: owners list courts, players book time slots.

**Live demo:** https://booking-platform-xi-kohl.vercel.app/ (the login page has demo accounts)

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

The site runs on [Vercel](https://vercel.com), with the database on
[Neon](https://neon.com). `vercel.json` describes two services on one domain: `web`,
and the API from `server/src/vercel.ts`. Import the repository as one project, leave
the root directory empty, and set the variables below. A push to `main` builds both,
applies new migrations and adds the demo accounts and courts. Other branches are not
deployed, because they would share the production database.

Vercel does not wait for CI, so `main` should only accept pull requests that passed it.
Import `.github/rulesets/main.json` on GitHub under Settings, Rules, Rulesets.

Vercel may run several copies of the API and pauses idle ones, so:

- Copies tell each other about bookings through PostgreSQL `LISTEN`/`NOTIFY`.
- Visits start the background jobs. With no visitors, a reminder can be late or missed.
- Each copy counts login attempts separately, so the limit is approximate.

The `Dockerfile` builds the whole app as one image for any other host. There,
`server/src/server.ts` keeps running and starts the jobs itself.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL. On Neon use the direct string, without `-pooler`: it also runs migrations |
| `JWT_SECRET` | At least 32 random characters |
| `TRUST_PROXY` | Docker only. Number of proxies in front of the app, used to find a visitor's real IP |
| `SEED_DEMO` | Docker only. `true` adds public demo accounts and courts |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional, test mode only. Without them players pay at the court |
| `RESEND_API_KEY`, `MAIL_FROM` | Optional. Without them no email is sent: reminders are only logged, and password reset says it is not available |
| `REQUIRE_VERIFIED_EMAIL` | `true` lets only confirmed emails book or list courts. Turn it on once `MAIL_FROM` uses your own domain, because before that Resend only delivers to your own address |
| `VITE_SITE_URL` | Docker build argument. The public address, for link previews and search engines. Vercel provides it |

### Online payment

1. Copy the test secret key from the Stripe dashboard into `STRIPE_SECRET_KEY`, and
   set `APP_URL` to the public address, where players return after paying.
2. Add a webhook endpoint for `checkout.session.completed` that points to
   `https://YOUR-APP/api/payments/webhook`, and copy its secret into `STRIPE_WEBHOOK_SECRET`.
   Locally, `stripe listen --forward-to localhost:4000/api/payments/webhook` prints one.
3. Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

## API

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/refresh` | Refresh cookie |
| POST | `/api/auth/logout` | Refresh cookie |
| GET | `/api/auth/me` | Logged in |
| POST | `/api/auth/send-verification` | Logged in |
| POST | `/api/auth/verify-email` | Link from the email |
| POST | `/api/auth/forgot-password` | Public |
| POST | `/api/auth/reset-password` | Link from the email |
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
| POST | `/api/bookings/:id/checkout` | The player who booked |
| GET | `/api/courts/:id/events` | Public, server-sent events |
| POST | `/api/payments/webhook` | Stripe, by signature |
| POST | `/api/bookings/:id/cancel` | The player who booked, or the court's owner |

`/sitemap.xml` and `/robots.txt` also come from the API, so the sitemap always lists every court.

Prices are in piastres. `opensAt` and `closesAt` are minutes after midnight in
Cairo, and `closesAt` passes 1440 for courts that close after midnight.

Make a registered user an admin with `npm run make-admin -- someone@example.com`.
