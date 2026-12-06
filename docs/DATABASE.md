# Database

Schema: [`database/schema.sql`](../database/schema.sql). Applied automatically on start (`CREATE TABLE IF NOT EXISTS`). Compatible with MySQL 8, MariaDB 10.x (XAMPP) and TiDB.

```mermaid
erDiagram
  categories ||--o{ products : has
  products ||--o{ devices : "IMEI units"
  products ||--o{ stock_moves : history
  customers ||--o{ sales : buys
  sales ||--|{ sale_items : contains
  products ||--o{ sale_items : sold_as
  suppliers ||--o{ purchases : supplies
  purchases ||--|{ purchase_items : contains
  repairs ||--o{ repair_parts : uses
  users ||--o{ activity_logs : performs
```

| Table | Purpose |
| --- | --- |
| `users` | Staff accounts, role, active flag, scrypt hash |
| `products`, `categories` | Catalog (specs and gallery stored as JSON text) |
| `devices` | One row per IMEI/serial with status `in_stock` / `sold` and cost |
| `stock_moves` | Every stock change with type, reference and user |
| `sales`, `sale_items` | Invoices; items snapshot name, price, cost, IMEI, warranty |
| `purchases`, `purchase_items`, `suppliers` | Buying side |
| `customers`, `payments` | Customer/supplier payments log |
| `repairs`, `repair_parts` | Workshop jobs |
| `orders` | Orders placed from the website (convert to a sale in the POS) |
| `expenses` | Operating expenses |
| `banners`, `pages`, `messages`, `branches`, `settings` | Website content and shop config |
| `activity_logs` | Audit trail |
| `images`, `backups` | Uploaded images and JSON backups (stored in DB for stateless hosting) |

Money columns are `DOUBLE`; for a larger production system consider migrating to `DECIMAL(12,2)`.
