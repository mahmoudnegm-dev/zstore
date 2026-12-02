# Deployment

## A) Local / XAMPP
1. Start MySQL in XAMPP (default `root`, no password).
2. `cp .env.example .env`, `npm install`, `npm run build`, `npm start`.
3. Open `http://localhost:3000` (store) and `/admin`.

## B) Free online: Vercel + TiDB Cloud Starter
1. **Database**: create a free TiDB Cloud Starter cluster, create a user, copy the connection details. Your URL looks like `mysql://USER:PASSWORD@HOST:4000/zstore` (TLS is used automatically). Create an empty database named `zstore` (tables are created on first request).
2. **API project** (Vercel, root directory = repo root): add env vars `DATABASE_URL`, `ZSTORE_ADMIN_PASSWORD`, `NODE_ENV=production`.
3. **Store project** (root directory `apps/store`) and **Admin project** (root directory `apps/admin`; its `vercel.json` maps `/admin/*` to the built app, so open `https://<admin-domain>/admin/`): in each `vercel.json`, replace `YOUR-API-PROJECT.vercel.app` with the API project's domain.
4. Optional demo data: `API=https://<store-domain> ADMIN_PASSWORD=... npm run seed`.

The frontends proxy `/api` and `/uploads` to the API, so cookies stay same-origin.

## Notes
- Vercel Hobby is for personal/non-commercial use. For a real shop use a small VPS or a paid plan.
- Keep off-site backups with the dashboard Backup page.
