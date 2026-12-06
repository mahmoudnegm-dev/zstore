# Architecture

## Overview
Three deployable pieces share one database:

| Piece | Path | Notes |
| --- | --- | --- |
| API | `server/`, entry `server/server.js` (and `api/index.js` for Vercel) | Express app, stateless |
| Store | `apps/store` | React SPA, talks to `/api/public/*` only |
| Admin | `apps/admin` | React SPA served under `/admin`, uses authenticated `/api/*` |

In local mode the API also serves the built React apps from one process. On Vercel each piece is its own project; the two frontends proxy `/api` and `/uploads` to the API project through `vercel.json` rewrites, so the browser only ever talks to its own origin and the session cookie stays `SameSite=Strict`.

## Backend design
- `server/db.js`: `mysql2` pool, `query/get/run`, and `tx()`. Transactions use `AsyncLocalStorage`, so any `db.*` call made inside `tx()` automatically joins the transaction connection.
- `server/auth.js`: scrypt hashing, HMAC-signed session cookie, permission table, login throttling.
- `server/server.js`: routes grouped by area. A small `crud()` factory generates validated CRUD endpoints for simple entities; money and stock operations (sales, purchases, repairs, backups) are hand written inside transactions.
- Statelessness: product images and backups are stored in MySQL (not on disk), the session secret lives in the database, and the daily backup is triggered lazily, so the same code runs on serverless.

## Business rules (enforced in the API)
- A sale decrements stock, marks IMEI devices as sold, snapshots the cost (`cogs`) at sale time, and writes stock movements, all in one transaction.
- IMEI-tracked products are sold one device per line and the IMEI must exist, belong to the product and be in stock.
- Credit sales require a customer. Customer payments are allocated to the oldest unpaid invoice first.
- Voiding a sale restores stock/devices and is permission-gated; voided invoices are excluded from reports and balances.
- Purchases receive stock (and IMEIs), update the product cost, and create a supplier balance.
- Repairs deduct spare parts from stock; profit = price - parts cost, counted when delivered.
- Profit = sales revenue - cost of goods sold + repair profit - expenses.
- Cashiers and technicians never receive cost data in API responses.

## Frontend design
Both apps use the same CSS design tokens (`theme.css`): near-black surfaces, mint green primary action, gold brand mark. RTL Arabic is the default direction. The admin app is responsive (sidebar collapses to a drawer on mobile) and has a generic `CrudPage` component driven by field configs.
