# Kairali Foods ERP – Decision Log

Resolves the open questions in `ARCHITECTURE.md` §12 and `PRD.md` ("to confirm" items).

**How to use this file**
- Every decision below is **Proposed**. Review each with the client, then change its status to **Confirmed** (or edit the decision).
- Agents must build only **Confirmed** decisions. If a task depends on a Proposed one, stop and ask.
- Needed before: **Week 1** = D-01, D-10. **Week 3** = D-02 to D-06. **Week 4** = D-07 to D-09.

## Already decided (from the documents)

| # | Decision | Source |
| --- | --- | --- |
| A1 | No separate driver role. Sales staff take orders, deliver and collect cash, each with their own login | ARCHITECTURE §4.3, §12.8 |
| A2 | Sales role may record **cash** payments only; all payments store `received_by` | ARCHITECTURE §7.2 |
| A3 | Expense and wastage value use the latest raw material purchase rate | PRD §5.6 |
| A4 | Delivery confirmation is online-only; offline writes are out of scope | ARCHITECTURE §4.1 |
| A5 | Production stays on the free tier, with the nightly off-platform backup and restore drill as compensating controls | ARCHITECTURE §2.3 |
| A6 | Credit limit only warns; it never blocks | PRD CUS-2 |

## D-01 Finished goods stock: per product or per batch?

**Question:** PRD-4 and PRO-5 store an expiry date per batch, but the ER diagram tracks stock movements per product.

**Options**
1. Stock per product only. Batch is recorded on production movements for traceability.
2. Stock per batch with FIFO/FEFO issue rules.

**Proposed: Option 1.** Products are fresh with a shelf life of days, and production is daily, so most stock sells within a day or two. Per-batch stock needs the user to pick a batch on every sale and delivery, which works against the 2-minute entry goal. Keep `batch_id` (nullable) on `finished_goods_movements` so batch-level reports can be added later without a migration. Show expiry date per batch on the production screen and the daily stock view only.

**Impact:** schema (Week 1). Status: Proposed.

## D-02 Order edit and cancel rules by status

**Question:** ORD-6 says rules "follow status (see section 5)" but section 5 only defines the flow.

**Proposed rules**

| Status | Meaning | Edit | Cancel |
| --- | --- | --- | --- |
| New | Entered, not yet planned | Fully editable (lines, qty, date, route) by Sales, Owner | Yes, with reason |
| Pending | Included in a production plan or a delivery list | Quantity and line changes allowed until delivery confirmation starts; each change is logged and shows a warning if a production plan already includes the order | Yes, with reason, until any line is confirmed |
| Delivered | All lines confirmed | Not editable. Corrections go through returns, or Owner-only adjustment with reason | No |
| Cancelled | Terminal | No | n/a |

- An order moves **New → Pending** when it is added to a production plan or assigned to a delivery.
- It moves **Pending → Delivered** when every line is confirmed (PRD §5.4).
- Date and route changes on a Pending order are allowed and logged.

**Impact:** `create_order`, `cancel_order`, new `edit_order` RPC. Status: Proposed.

## D-03 Returned goods for non-chapathi products

**Question:** Only chapathi is recyclable. What happens to returned appam, idiyappam, porotta and ghee chapathi?

**Proposed:** A return of a non-recyclable product creates a `wastage` movement (stock removed), valued at recipe cost at the latest purchase rate, and shown under wastage on the dashboard. Customer due is still reduced by the returned quantity at the order price (PRD DEL-3). Reason is mandatory.

**Impact:** `confirm_delivery`. Status: Proposed.

## D-04 Unsold closing stock: who moves it to recycled stock?

**Question:** Who triggers the day-end move, and when?

**Options:** automatic at a set time, or manual by staff.

**Proposed: manual, with a prompt.** The accountant or production supervisor taps "Close day stock" on the production screen. The screen pre-fills the unsold quantity of each recyclable product from stock on hand, and the user confirms or adjusts it, then `recycle_stock` runs. If it has not been done by the next morning, the dashboard shows a reminder. Automatic is risky because recorded stock can differ from what is physically left. Owner or Accountant can change the loss percentage (20 to 30, default 25).

**Impact:** `recycle_stock`, production screen. Status: Proposed.

## D-05 Voiding a bill after the day's cash closing

**Question:** Can a bill from a closed day be voided, and what happens to the stored cash difference?

**Proposed**
- A closed day's `cash_closings` row is never changed.
- Owner can void a bill from a closed day, with a reason. Accountant can only void bills from the current open day.
- The void is posted on the **day it is made**: stock returns and the cash refund both appear as entries dated the void day, so that day's expected cash goes down.
- The void record keeps a link to the original sale date, and the audit log shows it.

**Impact:** `void_pos_sale`, `close_cash`. Status: Proposed.

## D-06 Delivered quantity above ordered quantity

**Proposed:** Allowed, but only with an explicit confirmation and a mandatory flag. The line is marked "over-delivered", the order line quantity is raised and logged, and billing uses delivered quantity (PRD §5.4), so nothing is lost financially. Over-delivery above 10% of the ordered quantity (Owner can change this number) also shows a warning to Owner on the dashboard. If the client prefers a strict rule, block it and require the order to be edited first.

**Impact:** `confirm_delivery`. Status: Proposed.

## D-07 Expected cash formula and field cash

**Question:** PRD §5.8 says expected = opening cash + cash POS sales + cash collections − cash expenses ("to confirm"). Sales staff now collect cash in the field, so that cash is not in the counter drawer until it is handed over.

**Proposed**
- Keep the formula, but count only **cash collections that have been handed over** at the counter.
- `record_payment` from Sales marks the cash as "with staff" until the Accountant records it as received.
- A small "Cash handover" screen lists cash held by each salesperson and lets the Accountant mark it received.
- Cash POS sales are counted when the sale is made. Voids reduce them (see D-05).
- Cash expenses count only when payment mode is cash (see D-09).

**Impact:** `record_payment`, `close_cash`, one small extra screen. This is a small addition to scope, so confirm with the client. Status: Proposed.

## D-08 Success metrics marked "to confirm"

**Proposed values**
- Raw material stock accurate within 5% on the monthly physical check: **keep**.
- POS sale or order entered in under 2 minutes: **keep**, measured as user time from opening the screen to saving.

Status: Proposed.

## D-09 Opening cash float and cash expenses

**Questions:** Where does the opening float come from? Expenses have no payment mode in the ER diagram.

**Proposed**
- **Opening float:** pre-filled with the previous closing's actual counted cash. The user can change it, and a change needs a reason, which is stored.
- **Expenses:** add `payment_mode` (cash, UPI, bank) to `expenses`, default cash. Only cash expenses reduce expected cash. Cash expenses can be entered by Owner or Accountant.

**Impact:** schema (`expenses.payment_mode`), `close_cash`. Status: Proposed.

## D-10 Primary key type

**Proposed:** `bigint generated always as identity` on every table, with separate human-readable sequences for `bill_no` and `batch_no` (as recommended in ARCHITECTURE §6.2). Keep it consistent across all tables.

**Impact:** schema (Week 1). Status: Proposed.

## D-11 Housekeeping

- **PRD rule numbering:** the recycling rule is §5 rule 11 in `PRD.md` but is still called rule 10 in `ARCHITECTURE.md` §8. Update the architecture reference to rule 11.
- **Role names in code:** `owner`, `accountant`, `sales`. "Production supervisor" maps to `accountant`; "dispatcher" and delivery staff map to `sales`.
- **Order templates (ORD-3):** a template is a saved order without a date. "Repeat order" copies the last order or a template to a new delivery date.

Status: Proposed.

## Change log

| Date | Change | By |
| --- | --- | --- |
| | Initial proposals created | |
