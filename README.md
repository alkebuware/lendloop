# LendLoop

Borrow what you need. Lend what you don't.

LendLoop is a neighborhood tool-lending board built with Next.js, Clerk, Convex, TypeScript, and n8n. Neighbors can list tools, request date-ranged loans, approve or decline requests, and track automated notification activity.

## Features

- Public, read-only list of available tools showing only tool names and categories.
- Clerk sign-in for lending and borrowing.
- Authenticated catalog with category filtering and availability status.
- Create, edit, and delete your own tool listings.
- Borrow requests with pending, approved, declined, and returned states.
- Admin access enforced in Convex functions:
  - remove any listing;
  - view all loans;
  - mark a lender as a Trusted Lender.
- n8n request notifications and daily overdue reminders.
- HMAC-signed automation traffic in both directions.
- Idempotent reminder write-backs and visible per-loan automation activity.

## Architecture

```text
Next.js App Router UI
  ├─ Clerk authentication
  └─ Convex queries + mutations
       ├─ role-based access control in server functions
       ├─ internal action ──signed webhook──> n8n request-notification workflow
       └─ signed HTTP endpoints <──────────── n8n overdue-reminders workflow
```

Convex owns the system of record. UI hiding is never the authorization boundary: every mutation and restricted query checks the authenticated Clerk identity and ownership or admin role inside Convex.

### Data model

- `users`: Clerk subject, optional display fields, role, Trusted Lender flag.
- `tools`: owner Clerk subject, listing details, active/removed state.
- `borrowRequests`: tool, borrower/lender Clerk subjects, date range, status, reminder metadata.
- `automationEvents`: idempotency keys and user-visible automation activity.

The public catalog intentionally returns only `_id`, `name`, and `category`; owner identifiers and descriptions are not exposed to signed-out visitors.

## Security and data-minimization decisions

1. **Server-enforced RBAC.** `requireIdentity`, ownership checks, and admin checks run in Convex functions. Admins are bootstrapped by `ADMIN_EMAILS` and can subsequently be managed in the `users` table.
2. **No public owner data.** Signed-out users see only the information needed to browse tools.
3. **Minimal automation payloads.** n8n receives request IDs, status, dates, tool name, and opaque Clerk subjects, not email addresses or profile data.
4. **Signed webhooks.** Convex signs request-notification payloads with `N8N_WEBHOOK_SECRET`; n8n signs calls back to Convex with `N8N_CONVEX_SHARED_SECRET`. Signatures use HMAC-SHA256 over `<unix timestamp>.<body>` and are rejected after five minutes.
5. **Secrets stay out of source control.** `.env*` is ignored, exported n8n workflows reference environment variables, and no credential values are committed.
6. **Idempotent write-backs.** Reminder writes carry an `idempotencyKey`; Convex checks the key in the same mutation before updating reminder metadata or inserting activity.
7. **Input validation.** Convex validators and string/date checks constrain lengths, categories, ownership, and date ranges.

## Local setup

### 1. Install dependencies

Node.js 22+ is recommended.

```bash
npm install
```

### 2. Configure Clerk

Create a Clerk application, then create a JWT template named `convex` using Clerk's Convex integration. Copy your Clerk Frontend API URL and publishable key.

### 3. Configure Convex

```bash
cp .env.example .env.local
```

Fill in the Clerk and Convex variables in `.env.local`, then run:

```bash
npx convex dev
```

Set the Convex deployment environment variables:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-clerk-domain.clerk.accounts.dev
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set N8N_WEBHOOK_URL http://host.docker.internal:5678/webhook/lendloop-request-notification
npx convex env set N8N_WEBHOOK_SECRET replace-with-a-long-random-secret
npx convex env set N8N_CONVEX_SHARED_SECRET replace-with-a-different-long-random-secret
```

For local Docker-based n8n, `host.docker.internal` reaches the host on Docker Desktop. On Linux, use a reachable host/IP or run n8n outside Docker.

### 4. Run the app

```bash
npm run dev
```

Open http://localhost:3000.

### 5. Run n8n

Create a local `.env` or export values for Docker Compose:

```bash
N8N_ENCRYPTION_KEY=local-development-key
N8N_CONVEX_SHARED_SECRET=same-value-as-convex
N8N_WEBHOOK_SECRET=same-value-as-convex
CONVEX_HTTP_BASE_URL=https://your-deployment.convex.site
docker compose up
```

Import these files in n8n:

- `workflows/lendloop-request-notification.json`
- `workflows/lendloop-overdue-reminders.json`
- `workflows/lendloop-error-workflow.json`

Activate the two LendLoop workflows. Open each workflow's settings and select **LendLoop error workflow** as its error workflow so failures are visible. The error workflow currently logs the failure; in production it can page or email an operator.

> n8n Code nodes use Node's built-in `crypto` module for HMAC verification. `docker-compose.yml` sets `NODE_FUNCTION_ALLOW_BUILTIN=crypto` for that purpose. Keep the builtin allowlist as narrow as possible.

## n8n workflow behavior

### Request notification

1. Convex schedules `internal.n8n.sendRequestNotification` after request creation, approval/decline, or return.
2. The action sends only the required fields to n8n with `x-lendloop-timestamp` and `x-lendloop-signature` headers.
3. The n8n workflow reconstructs the canonical payload, verifies the HMAC and timestamp, and logs a mock notification. Replace the log step with email, Slack, or Discord if desired.

### Overdue reminders

1. A daily schedule signs an empty-body GET request to `/overdue-loans`.
2. Convex verifies the signature and returns approved loans whose end date has passed.
3. n8n logs a mock reminder for each borrower, signs a compact write-back body, and posts it to `/reminder-status`.
4. Convex verifies the signature, de-duplicates by `idempotencyKey`, increments reminder metadata, and inserts user-visible activity.

## Verification performed

- `npm run typecheck`
- `npm run build`
- `npx convex deploy --typecheck=disable`
- correctly signed `GET /overdue-loans` returns HTTP 200; unsigned or incorrectly signed requests return HTTP 401

## Production notes

Before running this as a real product I would:

- deploy a production Convex project and production Clerk instance with separate secrets;
- use a secrets manager or n8n credentials rather than plain Compose environment variables;
- replace mock notifications with a provider that supports delivery receipts and unsubscribe/preferences where appropriate;
- add rate limiting and abuse monitoring on the public HTTP endpoints;
- paginate every list view and add retention/deletion policies for automation events;
- add structured audit logs for admin removals and role/trusted-lender changes;
- write automated Convex function tests for ownership, role, overlap, and idempotency cases;
- put n8n behind authenticated access, pin its version, back up its encryption key, and monitor workflow failure alerts;
- use a production error destination instead of the logged mock error workflow;
- review date-range semantics with users (inclusive versus exclusive end dates) before launch.
