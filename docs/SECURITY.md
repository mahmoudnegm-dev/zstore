# Security

- **Passwords**: scrypt with per-user random salt; minimum 8 characters.
- **Sessions**: HMAC-SHA256 signed token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` in production), 12h lifetime. Disabled users are rejected on every request.
- **Brute force**: 5 failed logins per IP+username locks that pair for 15 minutes; login and public form endpoints are rate limited.
- **Authorization**: every API route declares the permission it needs; the UI only mirrors it.
- **Data exposure**: public endpoints use explicit field whitelists (cost price, internal notes and the session secret are never returned); cashiers/technicians do not receive cost fields.
- **Input**: parameterized queries everywhere, type/range validation, upload whitelist (png/jpeg/webp/gif, size limit, SVG rejected).
- **Headers**: CSP (`script-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`.
- **CSRF**: cookie is `SameSite=Strict` and state-changing routes require `application/json`.
- **Audit**: sensitive actions are logged with user and IP; restoring a backup never rewinds the log.
- **Secrets**: nothing secret is in the repo. Use environment variables (`DATABASE_URL`, optional `ZSTORE_SECRET`).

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

- Sessions are stateless HMAC tokens: logout/password change do not revoke
  already-issued tokens before expiry (admin role/active are re-read per
  request; customer tokens live 30 days). A `token_version` column is the
  planned fix.
- Rate limits and login lockouts are in-process memory: on serverless they
  reset per cold start and are not shared across instances. A shared store
  (DB/Upstash) is needed for hard limits.
- Upload validation trusts the declared MIME type (mitigated by `nosniff`,
  CSP and an image/video allowlist); magic-byte sniffing and chat-upload
  quotas are still open.
- Branch scoping is not enforced: `branch_id` is recorded but any cashier
  can sell into any branch. POS price/discount overrides are logged but not
  capped by role.
