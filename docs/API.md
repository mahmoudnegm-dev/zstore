# API reference

All routes are JSON. Authenticated routes need the `zs_sid` session cookie from `POST /api/auth/login`. Errors return `{ "error": "message" }` with a proper status (400, 401, 403, 404, 429).

## Public (no auth), prefix `/api/public`
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/settings` | Shop info, payment methods, branches |
| GET | `/categories` | Categories with product counts |
| GET | `/home` | Banners, featured, newest, deals |
| GET | `/products` | Search/filter: `q, category, brand, min, max, condition, sort, limit, offset` |
| GET | `/products/:id` | Product details + related items |
| GET | `/pages`, `/pages/:slug` | CMS pages |
| POST | `/orders` | Place an order (rate limited) |
| POST | `/contact` | Contact message (rate limited) |
| POST | `/repairs/track` | Track a repair by code + phone |
| POST | `/warranty/check` | Warranty status by IMEI |

## Auth
`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password`

## Admin (permission in brackets)
| Area | Routes |
| --- | --- |
| Users `[users]` | `GET/POST /api/users`, `PUT /api/users/:id` |
| Products `[products]` | `GET/POST /api/products`, `GET/PUT/DELETE /api/products/:id`, `/api/categories` CRUD, `POST /api/upload` |
| Inventory `[inventory]` | `GET /api/inventory`, `POST /api/inventory/adjust`, `GET /api/inventory/moves`, `GET/POST /api/devices`, `DELETE /api/devices/:id` |
| Sales `[sales]` | `POST/GET /api/sales`, `GET /api/sales/:id`, `POST /api/sales/:id/void` `[sales_void]` |
| Customers `[customers]` | CRUD `/api/customers`, `POST /api/customers/:id/payment`, `GET /api/customers/:id/history` |
| Suppliers/Purchases | CRUD `/api/suppliers`, `POST/GET /api/purchases`, `POST /api/suppliers/:id/payment` |
| Repairs `[repairs]` | `GET/POST /api/repairs`, `GET/PUT /api/repairs/:id`, `POST/DELETE` parts |
| Orders & messages | `GET/PUT /api/orders`, `GET/PUT /api/messages` |
| Expenses `[expenses]` | CRUD `/api/expenses` |
| Reports `[reports]` | `/api/reports/summary, series, top-products, debts, expenses`, `GET /api/dashboard` |
| Content `[content]` | CRUD `/api/banners`, `/api/pages` |
| Settings `[settings]` | `GET/PUT /api/settings`, CRUD `/api/branches` |
| Logs `[logs]` | `GET /api/logs` |
| Backups `[backup]` | `GET/POST /api/backups`, `GET .../:name/download`, `POST .../:name/restore`, `POST /api/backups/upload`, `DELETE` |
