<div align="center">

# Z.STORE

**A complete store management system for mobile & electronics shops**
Customer storefront · Admin dashboard · POS · REST API · MySQL

[![Live storefront](https://img.shields.io/badge/LIVE_STOREFRONT-zstore--wine.vercel.app-e8c14a?style=for-the-badge&logo=vercel&logoColor=black)](https://zstore-wine.vercel.app)
[![Live dashboard](https://img.shields.io/badge/LIVE_DASHBOARD-zstore--admin.vercel.app-2ee6a6?style=for-the-badge&logo=vercel&logoColor=black)](https://zstore-admin.vercel.app/admin/)

![Node](https://img.shields.io/badge/Node.js-22-3c873a?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)
![MySQL](https://img.shields.io/badge/MySQL_8_%7C_MariaDB_%7C_TiDB-00758f?logo=mysql&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Tests](https://img.shields.io/badge/API_tests-13-2ee6a6)
![License](https://img.shields.io/badge/license-MIT-e8c14a)

<a href="https://zstore-wine.vercel.app"><img src="docs/screenshots/store-home.png" alt="Z.STORE storefront" width="820"/></a>

</div>

> **بالعربي:** Z.STORE نظام إدارة متكامل لمحلات الموبايلات والإلكترونيات. واجهة عملاء (React) مربوطة بقاعدة بيانات MySQL، ولوحة تحكم فيها المنتجات والمخزون وأرقام IMEI ونقطة البيع والفواتير والفروع والعملاء والمديونيات والموردين والمشتريات والصيانة والمصروفات والأرباح والتقارير والصلاحيات وسجل العمليات والنسخ الاحتياطي والمحادثة المباشرة مع العملاء. الواجهة عربية RTL بهوية سوداء + أخضر نعناعي + ذهبي، وكل الأرقام والأسعار تُقرأ من قاعدة البيانات مباشرة.

## Live demo

| App | URL | What you see |
| --- | --- | --- |
| **Customer storefront** | https://zstore-wine.vercel.app | Catalog, product pages, cart + checkout, warranty check by IMEI, repair tracking, live chat |
| **Admin dashboard** | https://zstore-admin.vercel.app/admin/ | Dashboard, POS, invoices, inventory/IMEI, repairs, reports, content, chats, backups |
| **REST API** | https://zstore-api.vercel.app/api/public/settings | Public JSON API used by the storefront |

Hosted on Vercel + TiDB Cloud (free tiers), so the first request after a quiet period can take a few seconds while the serverless function wakes. The dashboard login is the shop owner's; credentials are never stored in this repository.

## Why this project

Most "shop" demos are a static page with hard-coded products. Z.STORE treats the shop as a real business: stock movements, IMEI-level serials, credit sales, supplier balances, repairs, profit, branches and an audit trail are modelled, enforced inside database transactions, and covered by an end-to-end API suite.

## Features

### Admin dashboard (`/admin`)

| Area | What it does |
| --- | --- |
| **Point of sale** | Search/scan by name, barcode or IMEI. The price fills itself from the product (tap it only to override), totals and change recalculate live, the sale is booked on a branch, partial payment is allowed with a customer, and the invoice opens ready to print |
| **Invoices** | Professional A4 invoice: Z.STORE as the seller with the branch, customer and cashier, IMEI + warranty per line, and a totals block with **الإجمالي / المدفوع / المتبقي**; paid, credit and void states; void restores stock; partial returns restock and keep the original invoice intact |
| **Inventory** | Live stock, low-stock alerts, adjustments, full movement history, **IMEI / serial tracking per device** with per-unit cost |
| **Products** | Images (per colour), specs, colours, storage, price, old price, cost, warranty, barcode, condition (new / used / refurbished), visibility |
| **Customers** | Profiles, purchase history, outstanding balances, payment collection applied oldest-invoice-first |
| **Suppliers & purchases** | Purchase invoices that receive stock and IMEIs, update cost, track what you owe, record payments |
| **Repairs** | Intake, status workflow, spare parts deducted from stock, cost/profit per job, public tracking code |
| **Warranty** | Warranty log per sold device, checkable by the customer with an IMEI |
| **Finance** | Expenses by category, daily/monthly revenue, gross and net profit, top products, debts, stock value |
| **Website content** | Hero slider, offers, promo banners, pages, categories, shop info, branches and payment methods, editable without code |
| **Chats & messages** | WhatsApp-style inbox: reply, copy, forward, emoji reactions on any message, images/files, typing indicator, read receipts, unread badges |
| **Users & roles** | `admin`, `manager`, `cashier`, `technician`, with server-enforced permissions (e.g. cashiers never receive cost prices) |
| **Activity log** | Who did what and when: logins, sales, voids, price changes, stock adjustments, backups, restores |
| **Backup & restore** | One-click snapshots, daily automatic backup, download/upload, restore that takes a pre-restore backup and never rolls back the audit log |

### Customer storefront (`/`)

Arabic RTL by default with a one-tap English switch: home with the three-device hero (staggered entrance animation), brand rows, categories, search and filters (brand, price, condition, stock, offers), product pages with colour variants and specs, cart and checkout (home delivery or branch pickup), one-tap **WhatsApp ordering**, repair tracking, warranty check by IMEI, contact form, CMS pages, and a floating live chat with emoji reactions, forwarding and file upload. Every action answers with a toast, and the layout is verified from 360px phones up to a 1440px desktop.

<table>
<tr><td><img src="docs/screenshots/store-product.png" alt="Product page"/></td><td><img src="docs/screenshots/admin-pos.png" alt="Point of sale"/></td></tr>
<tr><td><img src="docs/screenshots/admin-dashboard.png" alt="Dashboard"/></td><td><img src="docs/screenshots/admin-reports.png" alt="Reports"/></td></tr>
<tr><td><img src="docs/screenshots/store-home-mobile.png" alt="Storefront on a phone"/></td><td><img src="docs/screenshots/admin-mobile.png" alt="Dashboard on a phone"/></td></tr>
</table>

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, React Router, Vite (two separate apps: `apps/store`, `apps/admin`) |
| API | Node.js 22, Express 4 (one function on Vercel, one process locally) |
| Database | MySQL 8 / MariaDB (XAMPP) / TiDB Cloud (MySQL compatible) through `mysql2`, all money paths inside transactions |
| Auth | scrypt password hashing, signed HttpOnly `SameSite=Strict` cookie sessions, role-based permissions, login lockout |
| Hosting | Vercel (3 projects) + TiDB Cloud Starter, free tiers. Runs locally with one command |

Everything is plain open source. No paid services.

## Architecture

```mermaid
flowchart LR
  C[Customer browser] -->|React SPA| S[apps/store]
  A[Admin browser] -->|React SPA| D[apps/admin]
  S -->|/api/public/*| API[(Express API)]
  D -->|/api/* + session cookie| API
  API --> DB[(MySQL / TiDB)]
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATABASE.md](docs/DATABASE.md), [docs/API.md](docs/API.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project structure

```
zstore/
├── server/            Express API (db layer, auth, routes, business rules)
├── database/          schema.sql, seed.js (demo data), seed-images/
├── apps/
│   ├── store/         React customer website
│   └── admin/         React admin dashboard
├── api/index.js       Vercel serverless entrypoint
├── tests/             end-to-end API test suite
├── docs/              architecture, API, DB, security, deployment
└── .github/workflows  CI (MySQL service + tests)
```

## Quick start (local)

Requirements: Node.js 18+ (22 recommended) and any MySQL/MariaDB (XAMPP works).

```bash
git clone <this-repo> && cd zstore
cp .env.example .env            # edit DB_* if needed (XAMPP default works: root, no password)
npm install
npm run build                   # builds both React apps
npm start                       # API + both apps on http://localhost:3000
```

On first start the database and tables are created automatically and an admin account is printed in the console (or set `ZSTORE_ADMIN_PASSWORD`). Store: `http://localhost:3000`, dashboard: `http://localhost:3000/admin`.

Load demo data (products with images, IMEI stock, customers, sales, a repair, expenses, users):

```bash
npm run seed
```

## Tests

```bash
npm test
```

`tests/run.sh` creates a throw-away `zstore_test` database, boots the API on a spare port and runs 13 end-to-end checks over HTTP: auth and permissions, product CRUD, stock moves, an IMEI sale, a credit sale, a partial return, repair parts, and the public endpoints. CI runs the same suite against a MySQL service (`.github/workflows/ci.yml`).

## Deploy

Three Vercel projects from this one repository (`api`, `apps/store`, `apps/admin`) plus a MySQL-compatible database. Set `DATABASE_URL` (or `DB_*`) and `ZSTORE_SECRET` in the API project, then push to `main`; the build scripts and `vercel.json` files are already in place. Full steps: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Security & performance notes

- **Headers on every response:** Content-Security-Policy (no inline scripts, `frame-ancestors 'none'`), HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP.
- **Sessions:** scrypt-hashed passwords, HMAC-signed HttpOnly `SameSite=Strict` cookies (Secure in production), 12-hour expiry, no tokens in `localStorage`.
- **Authorisation is server-side:** every admin route passes a permission check; the role matrix lives in one place (`server/auth.js`) and a route without a gate fails closed. Cost prices are stripped for roles that may not see them.
- **Abuse limits:** login lockout after 5 failures plus IP rate limits on login, orders, contact, repair and warranty endpoints; the warranty lookup has its own per-IP budget so IMEIs cannot be enumerated.
- **Uploads:** permission-gated, MIME-checked, size-capped (3 MB images / 8 MB video), stored in the database and served with an immutable cache header.
- **SQL:** every query is parameterised; multi-step money operations run inside `db.tx`.
- **Frontend:** no `dangerouslySetInnerHTML` anywhere; user content renders as text.
- **Weight (measured on this build):** storefront 270 kB JS / 56 kB CSS (89 kB + 13 kB gzip), dashboard 264 kB JS / 25 kB CSS (83 kB + 6 kB gzip). Images are AVIF/WebP, non-hero media is lazy-loaded, and public GETs are cached at the edge for 60–600s with stale-while-revalidate.

## Branches

The system is multi-branch: every sale records the branch it was booked on and the invoice prints it. The live demo carries the shop's two real branches (كفر الزيات – الغربية، مدينة نصر – القاهرة); add or edit them in **الإعدادات والفروع**.

## License

MIT — see [LICENSE](LICENSE).

<div align="center"><sub>Designed by Eng. Mahmoud Negm &amp; Mahmoud Abu Ghazia</sub></div>
