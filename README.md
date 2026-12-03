<div align="center">

# Z.STORE

**A complete store management system for mobile & electronics shops**
Admin dashboard · Customer storefront · REST API · MySQL

![Node](https://img.shields.io/badge/Node.js-22-3c873a?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)
![MySQL](https://img.shields.io/badge/MySQL-8%20%7C%20MariaDB%20%7C%20TiDB-00758f?logo=mysql&logoColor=white)
![Tests](https://img.shields.io/badge/API%20tests-12%2F12-2ee6a6)
![License](https://img.shields.io/badge/license-MIT-e8c14a)

<img src="docs/screenshots/store-home.png" alt="Z.STORE storefront" width="720"/>

</div>

> **بالعربي:** Z.STORE نظام إدارة متكامل لمحلات الموبايلات والإلكترونيات. موقع عملاء (React) مرتبط مباشرة بقاعدة بيانات MySQL، ولوحة تحكم للإدارة فيها المنتجات والمخزون وأرقام IMEI ونقطة البيع والفواتير والعملاء والمديونيات والموردين والمشتريات والصيانة والمصروفات والأرباح والتقارير والصلاحيات وسجل العمليات والنسخ الاحتياطي. الواجهة عربية RTL بهوية سوداء + أخضر نعناعي + ذهبي.

## Live demo

| App | URL |
|---|---|
| Customer storefront | https://zstore-wine.vercel.app |
| Admin dashboard | https://zstore-admin.vercel.app |
| REST API | https://zstore-api.vercel.app/api/public/settings |

Demo accounts for the dashboard are available to the store owner on request (seeded demo data). Hosted on Vercel + TiDB Cloud free tiers, so first load can take a few seconds while the function wakes.

The storefront follows the shop's own design (light theme, blue buttons, red heading underlines, black series panels, dark footer) with a full catalog of phones (iPhone, Samsung, Xiaomi) and accessories loaded from `server/catalog.js`.

## Why this project

Most "shop" demos are a static storefront with hard-coded products. Z.STORE treats the shop as a real business: stock moves, serial numbers, credit sales, supplier balances, repairs, profit and an audit trail are all modelled, enforced in transactions, and covered by end-to-end tests.

## Features

### Admin dashboard (`/admin`)
| Area | What it does |
| --- | --- |
| **Products** | Add/edit/hide products with images, specs, colors, storage options, price, old price, cost, warranty, barcode, condition (new / used / refurbished) |
| **Inventory** | Live stock, low-stock alerts, manual adjustments, full stock movement history, **IMEI / serial tracking per device** |
| **Point of sale** | Search or scan barcode/IMEI, discounts, payment methods, partial payment (credit sale), printable invoices, void with stock restore |
| **Customers** | Profiles, purchase history, outstanding balances, collect payments (applied oldest invoice first) |
| **Suppliers & purchases** | Purchase invoices that receive stock (and IMEIs), update cost, track what you owe, record payments |
| **Repairs** | Intake, status workflow, spare parts (deducted from stock), cost/profit per job, public tracking code for the customer |
| **Finance** | Expenses by category, daily/monthly revenue, gross and net profit, top products, debts, stock value |
| **Website content** | Hero slider, offers, promo banners, custom pages, categories, shop info, branches and payment methods, all editable without code |
| **Users & roles** | `admin`, `manager`, `cashier`, `technician` with server-enforced permissions (e.g. cashiers never receive cost prices) |
| **Activity log** | Who did what and when: logins, sales, voids, price changes, stock adjustments, backups, restores |
| **Backup & restore** | One-click JSON snapshots, automatic daily backup, download / upload, safe restore (takes a pre-restore backup, audit log is never rolled back) |

### Customer website (`/`)
Responsive Arabic RTL storefront: home with slider/offers, categories, search + filters (brand, price, condition, stock, offers) + sorting, product pages with variants and specs, cart and order checkout, one-tap **WhatsApp ordering**, repair tracking, warranty check by IMEI, contact form, CMS pages. Prices and stock come live from the database.

<table><tr>
<td><img src="docs/screenshots/store-product.png" alt="Product page"/></td>
<td><img src="docs/screenshots/admin-pos.png" alt="Point of sale"/></td>
</tr><tr>
<td><img src="docs/screenshots/admin-dashboard.png" alt="Dashboard"/></td>
<td><img src="docs/screenshots/admin-reports.png" alt="Reports"/></td>
</tr></table>

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, React Router, Vite (two separate apps: `apps/store`, `apps/admin`) |
| API | Node.js 22, Express 4 |
| Database | MySQL 8 / MariaDB (XAMPP) / TiDB Cloud (MySQL compatible) through `mysql2` |
| Auth | scrypt password hashing, signed HttpOnly `SameSite=Strict` cookie sessions, role based permissions, login lockout |
| Hosting | Vercel (3 projects) + TiDB Cloud Starter, all free tiers. Also runs locally with one command |

Everything is plain open source. No paid services.

## Architecture

```mermaid
flowchart LR
  C[Customer browser] -->|React SPA| S[apps/store]
  A[Admin browser] -->|React SPA| D[apps/admin]
  S -->|/api/public/*| API[(Express API)]
  D -->|/api/* + session cookie| API
  API --> DB[(MySQL)]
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

Load realistic demo data (products with images, IMEI stock, customers, sales, a repair, expenses, users):

```bash
API=http://localhost:3000 ADMIN_PASSWORD=<admin password> npm run seed
```
The seed creates demo manager, cashier and technician accounts with randomly generated passwords (not printed). The admin sets or resets them from the Users page.

Development with hot reload: `npm run dev` (API), `npm run dev:store` (5173), `npm run dev:admin` (5174), both proxy `/api` to the API.

## Roles & permissions

| Permission | admin | manager | cashier | technician |
| --- | :-: | :-: | :-: | :-: |
| Sales / POS / orders / customers | ✅ | ✅ | ✅ | |
| Void invoices, view cost prices | ✅ | ✅ | | |
| Products, inventory, suppliers, purchases | ✅ | ✅ | view products | view products |
| Repairs | ✅ | ✅ | | ✅ |
| Expenses & reports | ✅ | ✅ | | |
| Content (banners, pages) | ✅ | ✅ | | |
| Users, settings, backups, activity log | ✅ | | | |

Permissions are enforced on the server for every route, not only hidden in the UI.

## Tests

```bash
npm test      # creates a throw-away database, boots the API, runs 12 end-to-end suites
```
Covers authentication and lockout, role isolation, product and IMEI rules, sale / credit / void accounting, purchases and supplier balances, repairs, profit reports, the public storefront API (including that cost never leaks), orders, content management, and backup → restore round trip.

## Deploy (free)

Short version: create a free TiDB Cloud Starter database, then import the repo into Vercel three times (API at repo root, `apps/store`, `apps/admin`). Full walkthrough in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

> Free tiers are great for a portfolio, a pilot or a small shop. For a busy production shop, run it on a small paid server or a VPS with a managed MySQL.

## Roadmap
- Barcode label printing, thermal receipt layout
- Installment plans with due dates and reminders
- Multi-branch stock transfers
- Email/WhatsApp notifications for repair status

## License
MIT, see [LICENSE](LICENSE).


## Product photos notice
Some product images are official press images and Wikimedia Commons photos, used for a **non-commercial portfolio demo only**. Replace them with shop-owned photos before real commercial use. Sources and licenses: [docs/IMAGE-SOURCES.md](docs/IMAGE-SOURCES.md).

## Media assets (demo only)

Product photos, brand banner videos and category imagery are the property of Apple, Samsung and Xiaomi and are used here for a non-commercial portfolio demo. See `docs/IMAGE-SOURCES.md` for every source. **Replace all of them with photos and videos of your own stock before any commercial use.** Prices in the demo catalog follow public Amazon.eg listings and are not offers.

<!-- media-note -->
