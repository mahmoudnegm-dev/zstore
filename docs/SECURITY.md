# Security

- **Passwords**: scrypt with per-user random salt; minimum 8 characters.
- **Sessions**: HMAC-SHA256 signed token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` in production), 12h lifetime. Disabled users are rejected on every request. Tokens carry the account's `token_version`; logout, password change/reset, role change and disabling bump it, revoking every already-issued token immediately (admin and customer accounts alike). Logout therefore signs out all devices; a self-service password change re-issues the current session only.
- **Brute force**: 5 failed logins per IP+username (or IP+phone for customers) locks that pair for 15 minutes, counted in the database (`rate_limits` table) so the lockout is shared across serverless instances. Security-sensitive public endpoints (login, register, orders, coupon validation, contact/repair forms, chat start/upload, reviews, newsletter, stock alerts, tracking) use the same DB-backed limiter; high-frequency chat typing/react/quote/suggest calls keep the in-process limiter.
- **Authorization**: every API route declares the permission it needs; the UI only mirrors it.
- **Data exposure**: public endpoints use explicit field whitelists (cost price, internal notes and the session secret are never returned); cashiers/technicians do not receive cost fields.
- **Input**: parameterized queries everywhere, type/range validation, upload whitelist (png/jpeg/webp/gif, size limit, SVG rejected) **plus magic-byte sniffing**: stored bytes must prove the declared type (admin upload, chat upload and account photo; docx/xlsx/pptx must be real ZIP containers, legacy Office must be OLE, text must be NUL/control-free). Non-image/video uploads are served as `Content-Disposition: attachment`.
- **POS**: a cashier's effective discount (invoice discount + below-list price overrides) is capped at `pos_cashier_max_discount_percent` of the list subtotal (default 10%, admin-adjustable via the settings API, 100 disables; managers/admins uncapped; invoicing a web order is exempt because its offer/coupon discount was validated at checkout). A cashier assigned to a branch always sells into that branch.
- **Headers**: CSP (`script-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`.
- **CSRF**: cookie is `SameSite=Strict` and state-changing routes require `application/json`.
- **Audit**: sensitive actions are logged with user and IP; restoring a backup never rewinds the log.
- **Secrets**: nothing secret is in the repo. Use environment variables (`DATABASE_URL`, optional `ZSTORE_SECRET`).
- **Admin recovery**: there is no HTTP password-reset endpoint for admins. Recovery is deployment-env only (`ZSTORE_ADMIN_RESET_USER` / `ZSTORE_ADMIN_RESET_PASSWORD`, applied on API boot, sessions revoked, lockout cleared, audit-logged, password never logged). It is idempotent once applied, but the variables must be removed and the API redeployed right after use - see docs/DEPLOYMENT.md. `ZSTORE_ADMIN_PASSWORD` only seeds the first admin on an empty users table; changing it later does nothing.

Before real use: change/delete demo users, set a strong admin password, serve over HTTPS, and keep off-site backups (use *Download* in the Backup page).

## Order benefits & stock integrity (2026-12-26 audit fixes)

- **Pending orders count nothing.** Offer/coupon usage and loyalty-point
  *earn* are applied only when the shop confirms or completes an order
  (`orders.usage_counted` tracks this; usage limits are re-checked under row
  locks at confirmation, so the first confirmed order wins the last use and
  confirming beyond the limit is refused). Cancelling a confirmed order
  restores the usage and reverses the earn; deleting a cancelled order
  leaves nothing behind. A pending guest order with an unverified phone
  therefore cannot burn a limited coupon/offer or farm loyalty points.
  The one exception is loyalty *redemption*: it is a hold taken at checkout
  (signed-in customers only) so the same points cannot fund two pending
  orders, and it is restored on cancel. Every status transition reconciles
  the loyalty ledger to the desired net for that status, so
  cancel/restore cycles stay truthful. A one-time bootstrap reconciliation
  (`order_benefits_v2`) frees usage/earn held by pre-fix pending orders.
- **Stock/IMEI races.** POS sales, voids and returns lock product rows
  (sorted by id), then device rows (sorted by IMEI), then the linked order,
  and use conditional updates (`stock>=qty`, `status='in_stock'`) with
  affected-row checks. Duplicate lines are aggregated before stock checks
  in both POS and web orders. An order cannot be invoiced twice or after
  cancellation; voiding its invoice returns it to *confirmed*.
- **No stock reservation for web orders (by design).** Stock is decremented
  at POS invoicing and IMEI devices are allocated then, so reserving at
  order time would double-count. Web orders get a locked, aggregated
  availability gate at creation and a stock warning at confirmation; the
  hard gate is the conditional decrement at invoicing, which cannot
  oversell. If reservation is ever wanted, it needs device allocation and
  expiry handling, not just a decrement.
- **Hardening.** Passwords are bounded to 128 chars before scrypt (the JSON
  limit is 10MB for uploads); unknown-user logins run a dummy scrypt verify
  so timing does not reveal account existence; rate-limit keys use
  `req.ip` (trust-proxy) instead of raw `x-forwarded-for`; user search text
  is LIKE-escaped; user-supplied `LIMIT` is clamped; the guest chat bearer
  token travels in the `X-Chat-Token` header (not the URL) and is never
  returned by admin chat endpoints; dashboard fields are permission-scoped
  per role; backup restore caps decompressed size.

## Known remaining limitations

- Tokens issued before `token_version` existed carry no version and read as
  version 0 (the column default), so deploying revocation did not log anyone
  out; they are revoked by the first bump or by expiry (12h admin / 30 days
  customer). There is no customer self-service password-change endpoint yet;
  when one is added it must bump `accounts.token_version` like logout does.
- DB-backed rate limits are fixed aligned windows: a burst straddling a
  window edge can reach 2x the limit. High-frequency chat/quote/suggest
  limits are still per-instance memory (deliberate: a DB write per typing
  event is not worth it). Login lockout is exact, not windowed.
- Uploads are sniffed but not re-encoded: EXIF/metadata is not stripped and
  a valid image with appended payload is stored as-is (served with its
  sniffed type + `nosniff`, so it does not execute). Chat uploads still have
  no per-chat/total storage quota or expiry.
- Branch scoping is enforced only where money moves: an assigned cashier
  sells into their own branch. Read scoping is not enforced - sales lists,
  dashboard and reports still show all branches to roles that can open them,
  and managers/admins/unassigned cashiers can sell into any branch.
- The cashier discount cap has no settings UI field yet (API:
  `GET/PUT /api/settings` `pos_cashier_max_discount_percent`); returns and
  voids remain manager-gated rather than discount-capped.

## Analytics integrity
Visitors are real first-party sessions only: bot user-agents (incl. headless,
crawlers, link-preview fetchers) are rejected, refreshes/double-fires are deduped
server-side (30s page/product, 60s search), orders are recorded server-side only,
and no IP or raw session id is stored (salted hash only). Counts cannot be
inflated by the client beyond one event per session+target per window.
