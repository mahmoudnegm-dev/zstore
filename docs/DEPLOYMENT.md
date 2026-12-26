# Deployment

## A) Local / XAMPP
1. Start MySQL in XAMPP (default `root`, no password).
2. `cp .env.example .env`, `npm install`, `npm run build`, `npm start`.
3. Open `http://localhost:3000` (store) and `/admin`.

## B) Free online: Vercel + TiDB Cloud Starter
1. **Database**: create a free TiDB Cloud Starter cluster, create a user, copy the connection details. Your URL looks like `mysql://USER:PASSWORD@HOST:4000/zstore` (TLS is used automatically). Create an empty database named `zstore` (tables are created on first request).
2. **API project** (Vercel, root directory = repo root): add env vars `DATABASE_URL`, `ZSTORE_ADMIN_PASSWORD`, `NODE_ENV=production`.
3. **Store project** (root directory `apps/store`) and **Admin project** (root directory `apps/admin`; its `vercel.json` maps `/admin/*` to the built app, so open `https://<admin-domain>/admin/`): in each `vercel.json`, replace `zstore-api.vercel.app` with your API project domain.
4. Optional demo data: `API=https://<store-domain> ADMIN_PASSWORD=... npm run seed`.

The frontends proxy `/api` and `/uploads` to the API, so cookies stay same-origin.

## Notes
- Vercel Hobby is for personal/non-commercial use. For a real shop use a small VPS or a paid plan.
- Keep off-site backups with the dashboard Backup page.

## Admin password recovery (locked out?)
`ZSTORE_ADMIN_PASSWORD` / `ZSTORE_ADMIN_USER` are only read on the very first
run, when the users table is empty. Changing them later does **not** change
an existing admin's password.

To reset the admin password:
1. In the **API project** on Vercel (root directory = repo root), open
   Settings -> Environment Variables and add:
   - `ZSTORE_ADMIN_RESET_USER` = the admin username (optional, default `admin`)
   - `ZSTORE_ADMIN_RESET_PASSWORD` = the new password (8-128 characters)
   Apply to Production.
2. Redeploy the API project (Deployments -> latest -> Redeploy), then open
   the store/admin once so the API boots. On boot the reset is applied:
   the user is created if missing, set to active admin, its sessions are
   revoked and its login lockout is cleared. Check the API function logs for
   `[admin-reset] password reset ...` (the password is never logged).
3. Log in to the admin with the new password.
4. **Immediately remove both `ZSTORE_ADMIN_RESET_*` variables** from the API
   project and redeploy again. Leaving them set is idempotent (later boots
   are a no-op once applied), but a live reset secret in env is still a
   standing credential and must not stay there.

## Daily auto-backup (Vercel Cron)
`vercel.json` schedules `GET /api/cron/backup` daily 01:00 UTC. Set `CRON_SECRET`
(any long random value) in the API project's Production env vars; Vercel sends it
as a Bearer token and the endpoint rejects anything else. A lazy catch-up also
runs on the first admin dashboard request of the day. Only the latest 5 automatic
copies are kept; older automatic copies are deleted, manual ones never are.
