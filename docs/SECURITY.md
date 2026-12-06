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
