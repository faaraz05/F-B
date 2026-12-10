# Kairali Foods ERP — Week 6 Client UAT Script & Signoff Checklist

**Purpose:** Structured User Acceptance Testing (UAT) script covering PRD §9 Acceptance Criteria 1–7 on staging before go-live.  
**Tester Instructions:** Execute each scenario in order on staging using the designated role login. Record actual observed values and mark `[x] Pass` or `[x] Fail` (attach screenshot/notes for any failure).

---

## Pre-UAT Setup Checklist

- [ ] Staging environment is seeded with client master data (customers, products, recipes, raw materials, suppliers, employees) or rehearsed import workbook (`Docs/templates/kairali-import-template.xlsx`).
- [ ] Three test logins exist in staging: **Owner**, **Accountant**, and **Sales**.
- [ ] Tester has a desktop browser AND a mobile phone browser (for Delivery & POS mobile checks).

---

## Scenario 1 (PRD §9 AC-1): Order Lifecycle & Payment Status

- **Role:** Sales (create/deliver/partial cash), Accountant/Owner (production plan + final payment)
- **Preconditions:** Customer `Hotel Sagar` exists on `North Route` with customer-specific price for `Chapathi` (or standard price ₹6.00/pc). Product `Chapathi` is active (`recyclable = true`).
- **Test Inputs:**
  - Customer: `Hotel Sagar`
  - Delivery Date: Today (IST)
  - Item: `Chapathi`, Qty: `100` pcs
  - Delivery Confirmation: Delivered `90` pcs, Returned `10` pcs, Reason: `Damaged`
  - Payment 1: Cash ₹`200.00` allocated to the order
  - Payment 2: UPI for exact remaining balance allocated to the order
- **Exact Steps:**
  1. Sign in as **Sales** → open **Orders** → click **New Order**.
  2. Select `Hotel Sagar`, verify Route auto-fills, pick `Chapathi` × `100`, verify unit price & live total, and click **Create Order**.
  3. Confirm order opens with status **`New`** and payment status **`unpaid`**.
  4. Sign in as **Accountant** → open **Production** → click **Create / Sync Plan** for Today.
  5. Return to the order as **Sales** and verify status changed to **`Pending`**.
  6. Open **Deliveries** → click **New Delivery** → assign the order item to Sales driver → click **Create Delivery**.
  7. Tap **Confirm Stop** → enter Delivered `90`, Returned `10`, select chip `Damaged` → verify recalculated value = `90 × unit_price` → tap **Confirm Delivery**.
  8. Open the Order detail page and verify status **`Delivered`** and Effective Value = `90 × unit_price`.
  9. Open **Record Payment** → record Cash ₹`200.00` allocated to this order. Verify order outstanding decreased by ₹200 and status is **`partial`**.
  10. Sign in as **Owner** or **Accountant** → record UPI payment for the remaining balance allocated to the order.
- **Expected UI & DB Outcome:**
  - Order transitions `New` → `Pending` → `Delivered`.
  - Effective order value is billed on delivered qty (`90`), not ordered qty (`100`), and 10 returned `Chapathi` create a `recycle_entries` row + usable recycled stock.
  - `v_order_payment_status` transitions `unpaid` → `partial` → `paid` (`outstanding = ₹0.00`).
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 2 (PRD §9 AC-2): Raw Material Stock Across 3 Batches

- **Role:** Accountant or Owner
- **Preconditions:** Raw material `Wheat Flour` (`kg`) exists; Supplier `Kerala Mills` exists; `Chapathi` recipe uses `5.500 kg` of `Wheat Flour` per `100` pieces.
- **Test Inputs:**
  - Purchase: `100.000 kg` @ ₹`45.00/kg`, Bill `KM-101`
  - Batch 1: `Chapathi`, Qty `100` pcs (auto recipe)
  - Batch 2: `Chapathi`, Qty `200` pcs (auto recipe)
  - Batch 3: `Chapathi`, Qty `150` pcs, override `Wheat Flour` to `9.250 kg`, Wastage `5` pcs (`Burned edge`)
- **Exact Steps:**
  1. Open **Raw Materials & Stock** → note starting `Wheat Flour` stock (`S0`).
  2. Click **Record Purchase** → select `Kerala Mills`, Bill `KM-101`, `Wheat Flour` `100` kg @ ₹`45.00` → Save. Verify stock = `S0 + 100.000 kg`.
  3. Open **Production** → click **Record Batch** → enter `Chapathi`, `100` pcs → verify `Wheat Flour` auto-fills `5.500 kg` → Save.
  4. Record Batch 2 (`200` pcs, auto-fills `11.000 kg`) → Save.
  5. Record Batch 3 (`150` pcs, default `8.250 kg`) → change `Wheat Flour` used to `9.250 kg`, wastage `5` pcs (`Burned edge`) → Save.
  6. Check the green "Raw material remaining immediately after batch" banner and **Raw Materials & Stock** → **Movements** tab.
- **Expected UI & DB Outcome:**
  - Remaining stock = `S0 + 100 - 5.5 - 11.0 - 9.25 = S0 + 74.250 kg` (matches manual calculation exactly).
  - Batch 3 displays **`Overridden`** badge and logs an `OVERRIDE` row in `activity_log`.
  - Finished goods stock for `Chapathi` increased by `100 + 200 + 150 - 5 = 445` pcs, with expiry dates stored per batch.
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 3 (PRD §9 AC-3): Customer Dues Match Records (5 Sample Customers)

- **Role:** Owner or Accountant
- **Preconditions:** 5 test/sample customers configured with known opening balances, delivered orders, returns, POS credit sales, and payments (compare against client's Excel sheet).
- **Test Inputs:**
  - Customer 1: Opening ₹`500` + Order ₹`240` − Payment ₹`100` = ₹`640.00`
  - Customer 2: Opening ₹`0` + Order ₹`600` + POS Credit ₹`120` − Payment ₹`200` = ₹`520.00`
  - Customer 3: Opening ₹`1,000` − Payment ₹`1,000` = ₹`0.00`
  - Customer 4: Opening ₹`250` + Order ₹`120` + POS Credit ₹`60` = ₹`430.00`
  - Customer 5: Order ₹`360` − Partial Return ₹`60` − Payment ₹`150` = ₹`150.00`
- **Exact Steps:**
  1. Open **Payments & Ledger** → **Outstanding & Ageing** tab (or **Customers** → click each customer).
  2. Verify each of the 5 customers' balance due, paid total, and ageing buckets (`0–7`, `8–15`, `16–30`, `30+` days).
  3. Open **Customer Ledger** tab for Customer 2 and verify chronological debits, credits, and running balance.
  4. Click **WhatsApp** share link for an overdue customer and confirm `wa.me` pre-fills the customer's phone and formatted due message.
- **Expected UI & DB Outcome:**
  - All 5 balances match `opening_bal + delivered_order_value + pos_credit_sales - payments_total` to the paisa.
  - Ageing bucket sums equal `total_outstanding` for every customer.
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 4 (PRD §9 AC-4): POS Counter Sale & 3-Day Cash Closing

- **Role:** Accountant or Owner (test on mobile/tablet viewport too)
- **Preconditions:** Finished goods stock exists for `Appam` and `Chapathi`.
- **Test Inputs (3 consecutive test days):**
  - **Day 1:** Walk-in POS sale (`10 Appam` @ ₹7 = ₹`70` Cash). Close Day 1 cash with Opening Float ₹`0`, Actual Cash ₹`70`.
  - **Day 2:** Walk-in Split POS sale (`10 Appam` = ₹`70`, Cash ₹`50` + UPI ₹`20`) + Cash Expense (`Gas` ₹`10`). Close Day 2 cash with carried-over Float ₹`70`, Actual Cash ₹`105`.
  - **Day 3:** Linked customer POS partial credit (`10 Chapathi` @ ₹6 = ₹`60`, Cash ₹`40`, Credit ₹`20`) + Handed-over Sales Cash collection ₹`100`. Close Day 3 cash with carried-over Float ₹`105`, Actual Cash ₹`245`.
- **Exact Steps:**
  1. Note `Appam` finished goods stock on **Production → Finished Goods**.
  2. Open **POS Billing** → tap `Appam` until qty `10` → tap **Full Cash** → tap **Complete Sale**.
  3. Verify `Appam` stock decreased by exactly `10` pcs.
  4. Test walk-in short payment validation: add item, enter partial cash on Walk-in, tap **Complete Sale** → verify error blocks sale; switch to **Linked Customer** and confirm partial/credit sale succeeds (with soft warning if over credit limit).
  5. Open **Cash & Expenses** → record Cash Expense (Day 2) and close cash for each of the 3 days.
  6. Verify **Closing History** tab shows Opening Float, Expected Cash, Actual Cash, and Difference (`₹0.00`, `-₹5.00`, `₹0.00`).
- **Expected UI & DB Outcome:**
  - Each POS sale deducts exact sold pieces from `v_finished_goods_stock`.
  - Expected cash = `opening_float + cash_pos_sales + handed_over_cash_collections - cash_expenses - cash_voids_on_date`.
  - Unhanded cash still held by Sales staff does **not** inflate expected counter cash until marked received via **Cash Handover**.
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 5 (PRD §9 AC-5): Financial Dashboard Accuracy

- **Role:** Owner (and Accountant check)
- **Preconditions:** Scenarios 1–4 completed so orders, POS sales, collections, expenses, and wastage exist in the selected period.
- **Test Inputs:** Date filter = `Today` and `This Month`.
- **Exact Steps:**
  1. Open **Dashboard** (`/`) as **Owner**.
  2. Select `Today`, then `This Month`.
  3. Compare **Total Sales** (Customer Orders + Counter POS split) against the sum of delivered orders + non-void POS sales in the period.
  4. Compare **Collections by Mode** (`Cash`, `UPI`, `Bank`) against payments + POS payments.
  5. Verify **Total Outstanding**, **Ageing Bar**, **Raw Material Purchase Cost**, **Recorded Expenses**, **Wastage & Damaged**, **Gross Margin by Product**, **Day Cash Position**, and **Indicative P&L** ("Indicative only, not statutory").
- **Expected UI & DB Outcome:**
  - All dashboard figures match `dashboard_summary` and underlying transactions with zero discrepancy.
  - Action Reminders banner highlights any unclosed day stock, un-received staff cash, past unclosed cash days, or over-credit customers.
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 6 (PRD §9 AC-6): Role-Based Access Control (UI + Server)

- **Role:** Sales, Accountant, Owner
- **Preconditions:** All 3 role logins active.
- **Test Inputs:** Direct URL navigation to `/`, `/pos`, `/cash`, `/production`, `/stock`, `/reports`, `/employees`, `/admin-import`, `/activity-log`, `/customers/:id/prices`.
- **Exact Steps:**
  1. Sign in as **Sales**: verify sidebar shows **only** `Customers`, `Orders`, `Deliveries`, `Record Payment`, `Products`. Attempt direct URL navigation to `/pos`, `/reports`, `/employees` → verify blocked/redirected. Open **Record Payment** → verify only `Cash` mode is available. Open **Products** → verify recipes/costs and Edit Price are hidden.
  2. Sign in as **Accountant**: verify sidebar excludes `Employees`, `Excel Import`, `Activity Log`. Attempt direct URL navigation to `/employees` and `/customers/1/prices` → verify blocked/redirected. Open **Orders** → verify read-only (no New/Edit/Cancel buttons). Open **POS Billing** → verify yesterday's or closed-day bills have **Void** disabled.
  3. Sign in as **Owner**: verify all 14 navigation areas are accessible, price edits create `product_prices` history, and Owner can void closed/past POS bills with a mandatory reason.
- **Expected UI & DB Outcome:**
  - Each role sees only its permitted screens, and server-side RLS/RPC checks reject any disallowed API call (`42501`).
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Scenario 7 (PRD §9 AC-7): Reports Open & Export to Excel

- **Role:** Owner or Accountant
- **Preconditions:** Transactions exist in the selected period.
- **Test Inputs:**
  - Report 1: Customer Credit Report (`As of` = Today, toggle `Over limit only` and `Customer type`)
  - Report 2: Sales Summary Report (`From` = Month start, `To` = Today, test `Group by`: `Customer`, `Product`, `Route`, `Channel`)
- **Exact Steps:**
  1. Open **Reports** (`/reports`).
  2. On **Customer Credit Report**, verify rows, ageing buckets, and totals row load; click **Export Excel** and open the downloaded `.xlsx` file in Excel/LibreOffice.
  3. Switch to **Sales Summary Report**, verify totals row matches `Order Sales + POS Sales = Total Sales` across all 4 `Group by` options, and click **Export Excel**.
  4. Also open **Orders → Daily Order Summary** and click **Export Excel** to confirm daily production sheet export.
- **Expected UI & DB Outcome:**
  - Both reports open cleanly without errors.
  - Downloaded `.xlsx` files (`kairali-customer-credit_DD-MM-YYYY.xlsx` and `kairali-sales-summary_*.xlsx`) open with properly formatted `DD-MM-YYYY` dates, INR numeric columns, and totals rows.
- **Signoff:** `[ ] Pass` / `[ ] Fail`  
  **Notes:** \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

---

## Final UAT Signoff

| Role | Name | Date | Signature / Approval |
| --- | --- | --- | --- |
| Client Decision-Maker (Owner) | | | |
| Accounts / Production Lead | | | |
| Vendor QA Lead | | | |

