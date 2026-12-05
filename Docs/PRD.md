# Kairali Foods ERP (MVP) – Product Requirements Document

Version 0.1 (draft) · Based on Slash Digital Solutions Scope of Work v1.0, 18 November 2026

## 1. Overview

Kairali Foods produces and supplies fresh chapathi and related South Indian products (ghee chapathi, chapathi, appam, idiyappam, porotta) to retailers, hotels, canteens and distributors, and sells directly over the counter. Orders, stock, production, deliveries, counter sales, staff and payments are currently tracked in Excel, paper registers and WhatsApp.

This product is a web-based ERP (works on desktop, tablet and phone browsers) covering the order-to-payment flow, POS counter sales, daily production, raw material and finished goods stock, employees and a financial dashboard.

### 1.1 Problems to solve

1. Orders from WhatsApp and calls are missed or misunderstood.
2. Raw material stock is unknown, causing last-minute purchases and production stops.
3. Wastage and returns are unrecorded, so real margins are unknown.
4. Customer credit and payments are manual, and follow-ups are late.
5. Counter sales are not linked to stock or daily accounts.
6. The owner has no single daily view of production, sales, staff and money.

### 1.2 Goals and success metrics

- 100% of orders entered in the system within 4 weeks of go-live.
- Raw material stock accurate within 5% on monthly physical check (to confirm).
- Daily outstanding dues report with no manual compilation.
- A POS sale or order entered in under 2 minutes (to confirm).
- Daily sales, collections and expenses visible on the dashboard without manual work.

### 1.3 Non-goals (out of scope for MVP)

- Full accounting, tax filing, bank reconciliation
- GST invoice PDFs, credit notes, printed or PDF bills
- Goods receipt entry and low-stock alerts
- Attendance, payroll, PF/ESI
- POS hardware and payment gateways
- Multiple factories or branches
- Machine integration
- Native mobile apps
- Customer ordering portal
- Automatic WhatsApp capture
- E-invoicing and e-way bill
- Route optimisation, GPS, driver apps
- Demand forecasting
- Migration of historical transactions

## 2. Users and roles

Each system login links to one employee record. Every create or change of orders, stock, payments and bills is written to an activity log with the user's name.

| Role | Who | Can do |
| --- | --- | --- |
| Owner | Business owner | Everything, including financial dashboard, employees, price changes, bill void/return |
| Production supervisor and Accountant | Production and accounts staff | Production plan, batches, wastage, raw material stock, purchases, stock adjustments, payments, ledgers, expenses, reports, financial dashboard, POS billing, daily cash closing, bill void/return. No price master changes |
| Sales and dispatch | Sales person, dispatcher, drivers | Customers, orders, delivery lists, delivery confirmation |

> **Note:** `ARCHITECTURE.md` §4.3 extends the Sales role to record customer cash payments (a change from this PRD, where payments were Owner/Accountant only), and confirms there is no separate driver role.

## 3. Core workflow

```mermaid
flowchart LR
  A[Customer order keyed in by sales] --> B[Daily order summary by product and route]
  B --> C[Production plan]
  C --> D["Production batch (raw materials consumed, wastage recorded)"]
  D --> E[Finished goods stock]
  E --> F[Delivery by route and driver]
  F --> G["Delivery confirmation (delivered, returned, damaged)"]
  G --> H[Payment against customer ledger]
  H --> I[Dashboard]
```

In parallel:

- Raw material purchase → raw material stock
- POS counter sale → finished goods stock → daily cash closing → dashboard

## 4. Functional requirements

### 4.1 Customers (CUS)

- **CUS-1:** Create, edit, deactivate customers with name, type (retailer, hotel, canteen, distributor), contact, delivery address, route, GST number, payment terms.
- **CUS-2:** Each customer has a credit limit and paid amount; balance due is calculated automatically. When an order or credit sale would take the balance over the limit, the system shows a warning (it never blocks), and over-limit customers appear in the credit report.
- **CUS-3:** Customer detail screen shows order history, payment history and ledger.
- **CUS-4:** Customer-specific prices override the standard price list.
- **CUS-5:** Opening balance can be entered or imported per customer.

### 4.2 Products (PRD)

- **PRD-1:** Products: ghee chapathi, chapathi, appam, idiyappam, porotta; owner can add more.
- **PRD-2:** Sold by piece count only; no pack sizes.
- **PRD-3:** Price list per product; only Owner can change prices. Price changes keep history.
- **PRD-4:** Shelf life (days) per product; expiry date = production date + shelf life.
- **PRD-5:** Recipe (bill of materials) per product: raw material quantity per 100 pieces or per batch.

### 4.3 Orders (ORD)

- **ORD-1:** Create, edit, cancel orders with customer, delivery date, route, line items (product, count, price).
- **ORD-2:** Price defaults to customer-specific price, else standard price.
- **ORD-3:** Repeat order in one click for standing daily or weekly customers (copies a previous order or a saved template).
- **ORD-4:** Daily order summary by product and by route, feeding the production plan.
- **ORD-5:** Status: New, Pending, Delivered, Cancelled. Payment status: unpaid, partial, paid (derived from allocated payments).
- **ORD-6:** Edit and cancel rules follow status (see section 5).

### 4.4 POS (POS)

- **POS-1:** Quick sale screen: pick product, enter count, total auto-calculated.
- **POS-2:** Payment by cash or UPI; split payment allowed; payments may total less than the bill only for a sale linked to a customer (credit sale); the unpaid balance is added to that customer's due.
- **POS-3:** A sale is either a walk-in (no customer, paid in full) or linked to an existing customer. Only a linked sale can be on credit.
- **POS-4:** Each sale reduces finished goods stock.
- **POS-5:** Daily cash closing: opening cash float, expected cash vs actual cash counted, difference stored with the user's name.
- **POS-6:** Return or void of a bill with mandatory reason; Owner and Accountant only. Reverses stock and payment effects.

### 4.5 Production (PRO)

- **PRO-1:** Daily production plan derived from order quantities (planned quantity per product; editable).
- **PRO-2:** Batch entry: batch number, date, product, quantity produced, raw materials consumed (auto-calculated from recipe, editable), wastage quantity and reason.
- **PRO-3:** Raw material remaining is shown immediately after each batch.
- **PRO-4:** Finished goods stock increases from batches and decreases from deliveries and POS sales.
- **PRO-5:** Each batch stores production date and expiry date.
- **PRO-6:** Recycled stock (returned goods and unsold closing stock) can be used as an input to a batch; the loss percentage is applied when it is recycled and booked as a damaged expense.

### 4.6 Raw materials and stock (STK)

- **STK-1:** Raw materials (flour, oil, ghee, salt, sodium, gas, paper, parcel cover; units and quantities to be confirmed) with unit and reorder level.
- **STK-2:** Supplier master.
- **STK-3:** Purchase entry: supplier, material, quantity, rate, bill number; increases stock.
- **STK-4:** Production batches automatically deduct stock.
- **STK-5:** Stock adjustment with reason (damage, count correction) and user name.
- **STK-6:** Stock is derived from an immutable movement ledger, not edited directly.

### 4.7 Delivery (DEL)

- **DEL-1:** Delivery list by route and driver, mobile-friendly.
- **DEL-2:** Confirmation per line: quantity delivered, quantity returned or damaged, reason.
- **DEL-3:** Order value is recalculated on delivered quantity; returns reduce customer due.

### 4.8 Payments (PAY)

- **PAY-1:** Payment entry by cash, bank transfer or UPI against a customer; updates paid amount and balance.
- **PAY-2:** Payment can be allocated to specific orders or POS credit sales, or kept on account.
- **PAY-3:** Ledger and outstanding dues with ageing buckets 0-7, 8-15, 16-30, over 30 days.
- **PAY-4:** Invoice summary and outstanding bill generated from a fixed template and shared through a WhatsApp click-to-share link (no API, no GST invoice).

### 4.9 Employees (EMP)

- **EMP-1:** Employee records: name, role or job title, contact.
- **EMP-2:** Link a login to an employee with one of the three roles.
- **EMP-3:** Activity log of who created or changed orders, stock, payments, bills.

### 4.10 Financial dashboard (DSH)

Owner-facing screen with date filter (today, week, month, custom):

- Total sales (orders plus POS), split into customer sales and counter sales.
- Collections by payment mode; total outstanding with ageing.
- Raw material purchase cost and recorded expenses (simple entry by category such as wages, gas, transport, rent).
- Wastage and damaged (recycle loss) quantity and value.
- Estimated gross margin by product (recipe cost vs selling price).
- Day cash position, linked to POS cash closing.
- Top customers by sales and by dues.

P&L view is indicative only, not statutory.

### 4.11 Reports (RPT)

1. Customer credit, paid, outstanding, ageing.
2. Sales summary by customer, product, route and channel (order or POS) for a period.

All reports export to Excel.

### 4.12 Migration, training, launch

- One-time import of customers, products, suppliers, employees, opening stock and opening balances from the agreed Excel template, with validation and an error report.
- Two training sessions (up to 2 hours each), user guide, production deployment, daily automated backups, admin handover.

## 5. Business rules

1. Stock is never edited directly; every change is a movement record (purchase, production use, adjustment, wastage, sale, delivery, return, void).
2. Raw material consumption per batch defaults to recipe quantity scaled by quantity produced and can be overridden; the override is logged.
3. Order status tracks fulfilment: New → Pending → Delivered; Cancelled is possible from New or Pending. Payment status is a separate field (unpaid, partial, paid) derived from the payments allocated to the order.
4. A delivered order is billed on delivered quantity, not ordered quantity. One delivery can cover items from several orders; an order becomes Delivered once all its items are confirmed.
5. Customer balance due = opening balance + delivered order value + POS credit sales − payments − accepted returns.
6. Expense and wastage value use latest raw material purchase rate (confirmed: latest purchase rate).
7. Void or return requires reason, Owner or Accountant, and reverses the stock and payment effects with an audit entry.
8. Cash closing difference = actual cash − expected cash, where expected = opening cash + cash POS sales + cash collections − cash expenses (to confirm).
9. Only Owner can change price master or customer prices.
10. All write actions record user and timestamp.
11. Recycling (chapathi only; products carry a recyclable flag, switched on for chapathi): returned goods (from delivery confirmation) and unsold finished goods at day end move to recycled stock and are consumed in later production batches. A loss percentage (default 25%, adjustable from 20% to 30% by Owner or Accountant) is applied at recycling; the lost quantity is valued at recipe cost using latest purchase rates and shown as a damaged expense on the dashboard.

> **Numbering note:** in the source PDF, the recycling rule runs on from rule 10 on the next page. It is listed here as rule 11 for clarity. `ARCHITECTURE.md` §8 still refers to it as rule 10 and numbers the "all writes record user and timestamp" rule separately, so cross-references may be off by one for this rule.

## 6. Non-functional requirements

- Responsive web app (desktop, tablet, phone browsers); English UI, Malayalam or Hindi labels optional.
- Up to 10 simultaneous users, ~60 customers, 5-10 products, ~25 raw materials, ~10 employees at launch.
- POS sale or order entry in under 2 minutes; pages load in under 3 seconds on typical mobile data.
- Role-based access enforced on the server, not only in the UI.
- Daily automated backups; documented restore procedure.
- HTTPS everywhere; passwords hashed; session timeout.
- Full audit trail on financial and stock records.
- Indian conventions: INR, DD-MM-YYYY, Asia/Kolkata time zone.

## 7. Data model summary

The ER diagrams follow in section 8. Main entity groups:

| Group | Entities |
| --- | --- |
| Access and people | users, employees |
| Customers and pricing | customers, routes, customer_prices, products, product_prices |
| Recipes | recipes, recipe_items |
| Orders and delivery | orders, order_items, deliveries, delivery_items |
| Production | production_plans, production_batches, batch_materials |
| Stock | raw_materials, suppliers, purchases, purchase_items, raw_material_movements, finished_goods_movements |
| POS | pos_sales, pos_sale_items, pos_payments, cash_closings |
| Money | payments, payment_allocations, expense_categories, expenses |
| Audit | activity_log |

## 8. ER diagram

The model is shown as three views. Every table also carries `id` (primary key), `created_at` and `updated_at`; masters use an `active` flag instead of deletion so history stays intact. Customer balance is not stored: it is computed from opening balance, delivered order value, returns and payments.

### View 1: orders to cash (10 tables)

An order has many items; delivery confirmation records delivered and returned quantities per item; payments are allocated to orders, or left on account.

```mermaid
erDiagram
  routes ||--o{ customers : has
  customers ||--o{ customer_prices : has
  customers ||--o{ orders : places
  customers ||--o{ payments : makes
  products ||--o{ customer_prices : priced_for
  products ||--o{ order_items : ordered_as
  orders ||--o{ order_items : contains
  order_items ||--o{ delivery_items : delivered_as
  deliveries ||--o{ delivery_items : contains
  payments ||--o{ payment_allocations : split_into
  orders ||--o{ payment_allocations : receives

  routes {
    id PK
    name
    active
  }
  customers {
    id PK
    type
    route_id FK
    gst_no
    credit_limit
    opening_bal
  }
  customer_prices {
    customer_id FK
    product_id FK
    price
  }
  orders {
    id PK
    customer_id FK
    order_date
    status
    payment_status
  }
  products {
    id PK
    name
    price
    recyclable
    shelf_life_days
    active
  }
  order_items {
    order_id FK
    product_id FK
    qty
    unit_price
  }
  delivery_items {
    order_item_id FK
    delivered
    returned
    reason
  }
  deliveries {
    id PK
    driver_id FK
    route_id FK
    delivered_on
    status
  }
  payments {
    id PK
    customer_id FK
    paid_on
    amount
    mode
    reference
  }
  payment_allocations {
    payment_id FK
    order_id FK "nullable"
    pos_sale_id FK "nullable"
    amount
  }
```

### View 2: production and stock (10 tables)

Raw material and finished goods quantities are never edited directly; purchases, batches, wastage, sales and adjustments each write a movement row, and stock is the sum of movements. Batch consumption defaults from `recipe_items` and can be overridden. The movement tables are the stock ledgers.

```mermaid
erDiagram
  suppliers ||--o{ purchases : supplies
  purchases ||--o{ purchase_items : contains
  raw_materials ||--o{ purchase_items : bought_as
  raw_materials ||--o{ raw_material_movements : moves
  raw_materials ||--o{ recipe_items : used_in
  raw_materials ||--o{ batch_materials : consumed_as
  products ||--o{ recipe_items : has
  products ||--o{ production_batches : produced_in
  products ||--o{ finished_goods_movements : moves
  products ||--o{ recycle_entries : recycled_as
  production_batches ||--o{ batch_materials : uses
  production_batches ||--o{ finished_goods_movements : outputs
  recycle_entries ||--o{ finished_goods_movements : books

  suppliers {
    id PK
    name
    phone
    gst_no
    active
  }
  purchases {
    id PK
    supplier_id FK
    bill_no
    purchase_date
    total
  }
  purchase_items {
    purchase_id FK
    material_id FK
    qty
    rate
  }
  recycle_entries {
    product_id FK
    qty_returned
    loss_pct
    loss_qty
    date
  }
  raw_material_movements {
    material_id FK
    qty "signed +/-"
    type
    source
    user_id FK
  }
  raw_materials {
    id PK
    name
    unit
    reorder_level
  }
  batch_materials {
    batch_id FK
    material_id FK
    qty_used
    is_overridden
  }
  recipe_items {
    product_id FK
    material_id FK
    qty_per_100_pieces
  }
  finished_goods_movements {
    product_id FK
    qty "signed +/-"
    type
    source
    batch_id FK
  }
  production_batches {
    id PK
    batch_no
    date
    product_id FK
    qty
    wastage
    reason
  }
  products {
    id PK
    name
    price
    shelf_life_days
  }
```

Stock for a material or product is the sum of its movement rows; there is no editable stock column.

### View 3: POS, cash, expenses and audit (11 tables)

A sale may carry no customer (walk-in). Cash closing summarises the day's cash and UPI entries (a summary, not a foreign key); the activity log records every create or change with the user.

```mermaid
erDiagram
  customers |o--o{ pos_sales : buys
  pos_sales ||--o{ pos_sale_items : contains
  pos_sales ||--o{ pos_payments : paid_by
  products ||--o{ pos_sale_items : sold_as
  expense_categories ||--o{ expenses : groups
  employees ||--o| users : linked_to
  users ||--o{ cash_closings : closes
  users ||--o{ expenses : records
  users ||--o{ activity_log : performs

  customers {
    id PK
    name
    type
  }
  pos_sales {
    id PK
    bill_no
    total
    pay_status
    customer_id FK "nullable (walk-in)"
    void_reason
  }
  pos_sale_items {
    sale_id FK
    product_id FK
    qty
    unit_price
  }
  expense_categories {
    id PK
    name "wages, gas, transport, rent"
  }
  pos_payments {
    sale_id FK
    mode "cash or UPI"
    amount
  }
  products {
    id PK
    name
    price
    shelf_life_days
  }
  expenses {
    category_id FK
    amount
    spent_on
    note
    user_id FK
  }
  cash_closings {
    date
    float
    expected_cash
    actual
    diff
    closed_by FK
  }
  employees {
    id PK
    name
    job_title
    phone
    active
  }
  users {
    id PK
    employee_id FK
    username
    role "owner/accountant/sales"
  }
  activity_log {
    user_id FK
    action
    entity
    entity_id
    at
  }
```

## 9. Acceptance criteria

Mapped from the SOW:

1. An order moves through statuses and is paid with correct status at each step.
2. Raw material stock matches manual calculation for 3 test batches.
3. Dues for 5 sample customers match client records.
4. A POS sale reduces finished goods and cash closing matches for 3 test days.
5. Dashboard totals match underlying data.
6. Each role sees only its permitted screens.
7. Both reports open and export.
8. No open critical or high bugs.

## 10. Milestones

| Week | Deliverable |
| --- | --- |
| 1 | Kickoff, data and recipe collection, prototype, data model |
| 2 | Customers, products, raw materials, purchases, employees |
| 3 | Orders, production batches, finished goods, delivery |
| 4 | POS, payments, ledger |
| 5 | Dashboard, reports, data import, internal testing |
| 6 | UAT, fixes, go-live, training, handover |

## 11. Assumptions

- One factory, one location, one counter.
- Recipes and shelf life provided at kickoff.
- Master data supplied in the agreed Excel format.
- Cloud hosting chosen by the vendor.
- One client decision-maker.
