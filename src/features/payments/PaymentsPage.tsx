import {
  AlertTriangle,
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock,
  IndianRupee,
  Link2,
  MessageCircle,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR } from "../../lib/format";
import {
  buildWhatsAppInvoiceLink,
  formatOutstandingWhatsAppMessage,
} from "../../lib/whatsapp";
import { AllocatePaymentDialog } from "./AllocatePaymentDialog";
import type {
  CustomerBalanceSummary,
  PaymentCustomerOption,
  PaymentRecord,
} from "./api";
import {
  useAllocatePayment,
  useCreditReport,
  useCustomerAgeing,
  useCustomerBalances,
  useCustomerLedger,
  usePaymentCustomers,
  usePayments,
  useReceiveCashHandover,
  useRecordPayment,
  useSetOpeningBalance,
  useUnhandedOverCash,
} from "./hooks";
import { OpeningBalanceDialog } from "./OpeningBalanceDialog";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import {
  PAYMENT_MODES,
  PAYMENT_MODE_LABELS,
  canManageLedgerAndAgeing,
  roundMoney,
  type AllocatePaymentValues,
  type OpeningBalanceValues,
  type RecordPaymentValues,
} from "./schemas";

type PaymentsTab = "entries" | "ageing" | "handover" | "ledger";

const MODE_BADGE_STYLES: Record<string, string> = {
  cash: "bg-emerald-100 text-emerald-800",
  bank: "bg-sky-100 text-sky-800",
  UPI: "bg-violet-100 text-violet-800",
};

const LEDGER_TYPE_LABELS: Record<string, string> = {
  opening_balance: "Opening Balance",
  order: "Order",
  pos_sale: "POS Credit",
  payment: "Payment",
};

function WhatsAppShareButton({
  contact,
  message,
  label = "WhatsApp",
}: {
  contact: string | null | undefined;
  message: string;
  label?: string;
}) {
  const href = buildWhatsAppInvoiceLink(contact, message);
  if (!href) {
    return (
      <span
        title="No valid phone number on file"
        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-stone-400"
      >
        <MessageCircle className="h-3.5 w-3.5" />
        No Phone
      </span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
    >
      <MessageCircle className="h-3.5 w-3.5" />
      {label}
    </a>
  );
}

export function PaymentsPage() {
  const { profile } = useAuth();
  const role = profile?.role;
  const isOwnerOrAccountant = canManageLedgerAndAgeing(role);
  const isAllowedRole =
    role === "owner" || role === "accountant" || role === "sales";

  const [activeTab, setActiveTab] = useState<PaymentsTab>("entries");
  const [searchQuery, setSearchQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [recordOpen, setRecordOpen] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState<PaymentRecord | null>(
    null,
  );
  const [openingBalOpen, setOpeningBalOpen] = useState(false);
  const [openingBalCustomerId, setOpeningBalCustomerId] = useState<
    number | undefined
  >(undefined);
  const [selectedLedgerCustomerId, setSelectedLedgerCustomerId] =
    useState<number>(0);

  const effectiveTab: PaymentsTab = isOwnerOrAccountant ? activeTab : "entries";

  const customersQuery = usePaymentCustomers();
  const paymentsQuery = usePayments({
    role,
    currentUserId: profile?.userId,
    enabled: isAllowedRole,
  });
  const balancesQuery = useCustomerBalances(role, isAllowedRole);
  const ageingQuery = useCustomerAgeing(isOwnerOrAccountant);
  const creditReportQuery = useCreditReport(isOwnerOrAccountant);
  const handoverQuery = useUnhandedOverCash(isOwnerOrAccountant);

  const customers = useMemo(
    () => customersQuery.data ?? [],
    [customersQuery.data],
  );

  const effectiveLedgerCustomerId = useMemo(() => {
    if (selectedLedgerCustomerId > 0) return selectedLedgerCustomerId;
    return customers[0]?.id ?? 0;
  }, [selectedLedgerCustomerId, customers]);

  const ledgerQuery = useCustomerLedger(
    effectiveLedgerCustomerId,
    isOwnerOrAccountant && effectiveTab === "ledger" && effectiveLedgerCustomerId > 0,
  );

  const recordPaymentMutation = useRecordPayment();
  const allocatePaymentMutation = useAllocatePayment();
  const receiveHandoverMutation = useReceiveCashHandover();
  const setOpeningBalanceMutation = useSetOpeningBalance();

  const customerById = useMemo(() => {
    const map = new Map<number, PaymentCustomerOption>();
    for (const c of customers) {
      map.set(c.id, c);
    }
    return map;
  }, [customers]);

  const balanceByCustomerId = useMemo(() => {
    const map = new Map<number, CustomerBalanceSummary>();
    for (const b of balancesQuery.data ?? []) {
      map.set(b.customer_id, b);
    }
    return map;
  }, [balancesQuery.data]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (paymentsQuery.data ?? []).filter((p) => {
      if (modeFilter !== "all" && p.mode !== modeFilter) return false;
      if (!q) return true;
      const custName = (p.customers?.name ?? "").toLowerCase();
      const ref = (p.reference ?? "").toLowerCase();
      return (
        custName.includes(q) ||
        ref.includes(q) ||
        String(p.id).includes(q)
      );
    });
  }, [paymentsQuery.data, searchQuery, modeFilter]);

  const ageingRows = useMemo(
    () => ageingQuery.data ?? [],
    [ageingQuery.data],
  );

  const ageingTotals = useMemo(() => {
    return ageingRows.reduce(
      (acc, row) => ({
        bucket_0_7: roundMoney(acc.bucket_0_7 + Number(row.bucket_0_7 ?? 0)),
        bucket_8_15: roundMoney(acc.bucket_8_15 + Number(row.bucket_8_15 ?? 0)),
        bucket_16_30: roundMoney(
          acc.bucket_16_30 + Number(row.bucket_16_30 ?? 0),
        ),
        bucket_30_plus: roundMoney(
          acc.bucket_30_plus + Number(row.bucket_30_plus ?? 0),
        ),
        total_outstanding: roundMoney(
          acc.total_outstanding + Number(row.total_outstanding ?? 0),
        ),
      }),
      {
        bucket_0_7: 0,
        bucket_8_15: 0,
        bucket_16_30: 0,
        bucket_30_plus: 0,
        total_outstanding: 0,
      },
    );
  }, [ageingRows]);

  const handoverGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        receivedBy: string;
        label: string;
        totalAmount: number;
        items: PaymentRecord[];
      }
    >();

    for (const p of handoverQuery.data ?? []) {
      const existing = map.get(p.received_by);
      if (!existing) {
        const label =
          profile && p.received_by === profile.userId
            ? profile.employeeName
            : `Salesperson (${p.received_by.slice(0, 8)})`;
        map.set(p.received_by, {
          receivedBy: p.received_by,
          label,
          totalAmount: p.amount,
          items: [p],
        });
      } else {
        existing.totalAmount = roundMoney(existing.totalAmount + p.amount);
        existing.items.push(p);
      }
    }

    return Array.from(map.values());
  }, [handoverQuery.data, profile]);

  const totalUnhandedCash = useMemo(
    () =>
      roundMoney(
        handoverGroups.reduce((sum, g) => sum + g.totalAmount, 0),
      ),
    [handoverGroups],
  );

  if (!isAllowedRole) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        Access Restricted: You do not have permission to view Payments.
      </div>
    );
  }

  const tabs: Array<{ id: PaymentsTab; label: string; badge?: number }> = [
    { id: "entries", label: "Payments & Entry" },
    ...(isOwnerOrAccountant
      ? [
          { id: "ageing" as const, label: "Outstanding & Ageing" },
          {
            id: "handover" as const,
            label: "Cash Handover",
            badge: (handoverQuery.data ?? []).length || undefined,
          },
          { id: "ledger" as const, label: "Customer Ledger" },
        ]
      : []),
  ];

  const handleRecordPayment = async (
    values: RecordPaymentValues,
    clientRequestId: string,
  ) => {
    await recordPaymentMutation.mutateAsync({ values, clientRequestId });
    setRecordOpen(false);
  };

  const handleAllocatePayment = async (values: AllocatePaymentValues) => {
    await allocatePaymentMutation.mutateAsync(values);
    setAllocateTarget(null);
  };

  const handleReceiveHandover = async (paymentIds: number[]) => {
    await receiveHandoverMutation.mutateAsync(paymentIds);
  };

  const handleOpeningBalance = async (values: OpeningBalanceValues) => {
    await setOpeningBalanceMutation.mutateAsync(values);
    setOpeningBalOpen(false);
    setOpeningBalCustomerId(undefined);
  };

  const selectedLedgerCustomer = customerById.get(effectiveLedgerCustomerId);
  const selectedLedgerBalance = balanceByCustomerId.get(
    effectiveLedgerCustomerId,
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">
            Payments &amp; Ledger
          </h2>
          <p className="text-sm text-stone-500">
            {role === "sales"
              ? "Record customer cash collections and share balance summaries."
              : "Record payments, allocate to bills, track ageing, and receive field cash handovers."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwnerOrAccountant ? (
            <button
              type="button"
              onClick={() => {
                setOpeningBalCustomerId(undefined);
                setOpeningBalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              <Wallet className="h-4 w-4 text-amber-700" />
              Set Opening Balance
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setRecordOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
          >
            <Plus className="h-4 w-4" />
            Record Payment
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto border-b border-stone-200">
        <div className="flex gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap",
                effectiveTab === tab.id
                  ? "border-amber-700 text-amber-800"
                  : "border-transparent text-stone-600 hover:text-stone-900",
              )}
            >
              {tab.label}
              {tab.badge ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Payments & Entry */}
      {effectiveTab === "entries" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, ref, or #id..."
                className="min-h-[40px] w-full rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
              />
            </div>

            {isOwnerOrAccountant ? (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="payment-mode-filter"
                  className="text-xs font-medium text-stone-600"
                >
                  Mode:
                </label>
                <select
                  id="payment-mode-filter"
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className="min-h-[40px] rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900"
                >
                  <option value="all">All Modes</option>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-xs text-stone-500">
                Showing cash collections recorded by you.
              </p>
            )}
          </div>

          {paymentsQuery.isLoading ? (
            <LoadingState label="Loading payments..." />
          ) : paymentsQuery.isError ? (
            <ErrorState
              message={
                paymentsQuery.error?.message ?? "Could not load payments."
              }
              onRetry={() => void paymentsQuery.refetch()}
            />
          ) : filteredPayments.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
              No payment records found.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Allocation</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredPayments.map((p) => {
                      const cust =
                        p.customers ?? customerById.get(p.customer_id) ?? null;
                      const bal =
                        balanceByCustomerId.get(p.customer_id)?.balance ?? 0;
                      const waMsg = formatOutstandingWhatsAppMessage({
                        customerName:
                          cust?.name ?? `Customer #${p.customer_id}`,
                        balanceDue: bal,
                        asOfDate: p.paid_on,
                        recentPayment: {
                          amount: p.amount,
                          paidOn: p.paid_on,
                          mode: p.mode,
                          reference: p.reference,
                        },
                      });

                      return (
                        <tr key={p.id} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-stone-800">
                            {formatDateIN(p.paid_on)}
                          </td>
                          <td className="px-4 py-3 font-medium text-stone-900">
                            {cust?.name ?? `Customer #${p.customer_id}`}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold uppercase",
                                MODE_BADGE_STYLES[p.mode] ??
                                  "bg-stone-100 text-stone-700",
                              )}
                            >
                              {p.mode}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-stone-900">
                            {formatINR(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-stone-600">
                            {p.reference || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {p.mode === "cash" && !p.handed_over ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                                <Clock className="h-3 w-3" />
                                With Staff
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                {p.mode === "cash" ? "Handed Over" : "Cleared"}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {p.unallocated_amount === 0 ? (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                                Fully Allocated
                              </span>
                            ) : p.allocated_amount > 0 ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                                {formatINR(p.unallocated_amount)} on account
                              </span>
                            ) : (
                              <span className="rounded bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
                                On Account ({formatINR(p.amount)})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isOwnerOrAccountant &&
                              p.unallocated_amount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setAllocateTarget(p)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                                >
                                  <Link2 className="h-3.5 w-3.5" />
                                  Allocate
                                </button>
                              ) : null}
                              <WhatsAppShareButton
                                contact={cust?.contact}
                                message={waMsg}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 2: Outstanding & Ageing */}
      {effectiveTab === "ageing" && isOwnerOrAccountant ? (
        <div className="space-y-6">
          {/* Credit Report (Over-Limit Customers) */}
          <div className="rounded-xl border border-stone-200 bg-white">
            <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-stone-900">
                  Credit Report — Over Credit Limit
                </h3>
              </div>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                {(creditReportQuery.data ?? []).length} customer
                {(creditReportQuery.data ?? []).length === 1 ? "" : "s"}
              </span>
            </div>

            {creditReportQuery.isLoading ? (
              <LoadingState label="Checking credit report..." />
            ) : creditReportQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  message={
                    creditReportQuery.error?.message ??
                    "Could not load credit report."
                  }
                  onRetry={() => void creditReportQuery.refetch()}
                />
              </div>
            ) : (creditReportQuery.data ?? []).length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-stone-500">
                No customers are currently over their credit limit.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-amber-50/60 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Credit Limit</th>
                      <th className="px-4 py-3 text-right">Balance Due</th>
                      <th className="px-4 py-3 text-right">Over Limit By</th>
                      <th className="px-4 py-3 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(creditReportQuery.data ?? []).map((row) => {
                      const cust = row.customer_id
                        ? customerById.get(row.customer_id)
                        : undefined;
                      const waMsg = formatOutstandingWhatsAppMessage({
                        customerName: row.customer_name ?? "Customer",
                        balanceDue: Number(row.balance ?? 0),
                      });
                      return (
                        <tr key={row.customer_id ?? row.customer_name}>
                          <td className="px-4 py-3 font-medium text-stone-900">
                            {row.customer_name}
                          </td>
                          <td className="px-4 py-3 text-right text-stone-700">
                            {formatINR(row.credit_limit)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-stone-900">
                            {formatINR(row.balance)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-red-700">
                            {formatINR(row.over_limit_by)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <WhatsAppShareButton
                              contact={cust?.contact}
                              message={waMsg}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Customer Ageing Table */}
          <div className="rounded-xl border border-stone-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  Outstanding Dues &amp; Ageing (0–7 / 8–15 / 16–30 / 30+ Days)
                </h3>
                <p className="text-xs text-stone-500">
                  Total Outstanding:{" "}
                  <strong className="text-stone-900">
                    {formatINR(ageingTotals.total_outstanding)}
                  </strong>
                </p>
              </div>
            </div>

            {ageingQuery.isLoading ? (
              <LoadingState label="Loading ageing report..." />
            ) : ageingQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  message={
                    ageingQuery.error?.message ??
                    "Could not load customer ageing."
                  }
                  onRetry={() => void ageingQuery.refetch()}
                />
              </div>
            ) : ageingRows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-stone-500">
                No customer ageing data available.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">0–7 Days</th>
                      <th className="px-4 py-3 text-right">8–15 Days</th>
                      <th className="px-4 py-3 text-right">16–30 Days</th>
                      <th className="px-4 py-3 text-right">30+ Days</th>
                      <th className="px-4 py-3 text-right">Total Due</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {ageingRows.map((row) => {
                      const cust = row.customer_id
                        ? customerById.get(row.customer_id)
                        : undefined;
                      const bal =
                        (row.customer_id
                          ? balanceByCustomerId.get(row.customer_id)?.balance
                          : null) ?? Number(row.total_outstanding ?? 0);
                      const waMsg = formatOutstandingWhatsAppMessage({
                        customerName: row.customer_name ?? "Customer",
                        balanceDue: bal,
                        ageing: {
                          bucket_0_7: Number(row.bucket_0_7 ?? 0),
                          bucket_8_15: Number(row.bucket_8_15 ?? 0),
                          bucket_16_30: Number(row.bucket_16_30 ?? 0),
                          bucket_30_plus: Number(row.bucket_30_plus ?? 0),
                        },
                      });

                      return (
                        <tr
                          key={row.customer_id ?? row.customer_name}
                          className="hover:bg-stone-50/70"
                        >
                          <td className="px-4 py-3 font-medium text-stone-900">
                            {row.customer_name}
                          </td>
                          <td className="px-4 py-3 text-right text-stone-700">
                            {formatINR(row.bucket_0_7)}
                          </td>
                          <td className="px-4 py-3 text-right text-stone-700">
                            {formatINR(row.bucket_8_15)}
                          </td>
                          <td className="px-4 py-3 text-right text-stone-700">
                            {formatINR(row.bucket_16_30)}
                          </td>
                          <td
                            className={cn(
                              "px-4 py-3 text-right font-medium",
                              Number(row.bucket_30_plus ?? 0) > 0
                                ? "text-red-700"
                                : "text-stone-700",
                            )}
                          >
                            {formatINR(row.bucket_30_plus)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-stone-900">
                            {formatINR(row.total_outstanding)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {row.customer_id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpeningBalCustomerId(
                                      row.customer_id ?? undefined,
                                    );
                                    setOpeningBalOpen(true);
                                  }}
                                  className="min-h-[34px] rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                                >
                                  Opening Bal
                                </button>
                              ) : null}
                              <WhatsAppShareButton
                                contact={cust?.contact}
                                message={waMsg}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 border-stone-200 bg-stone-50 font-semibold text-stone-900">
                    <tr>
                      <td className="px-4 py-3">Totals</td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(ageingTotals.bucket_0_7)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(ageingTotals.bucket_8_15)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(ageingTotals.bucket_16_30)}
                      </td>
                      <td className="px-4 py-3 text-right text-red-700">
                        {formatINR(ageingTotals.bucket_30_plus)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(ageingTotals.total_outstanding)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Tab 3: Cash Handover (D-07) */}
      {effectiveTab === "handover" && isOwnerOrAccountant ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Banknote className="h-5 w-5 text-amber-700" />
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  Field Cash With Sales Staff (D-07)
                </p>
                <p className="text-xs text-stone-600">
                  Only cash marked received counts toward counter drawer cash in
                  daily closing.
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs text-stone-600">Total Pending Handover</p>
              <p className="text-lg font-bold text-amber-900">
                {formatINR(totalUnhandedCash)}
              </p>
            </div>
          </div>

          {handoverQuery.isLoading ? (
            <LoadingState label="Loading pending cash handovers..." />
          ) : handoverQuery.isError ? (
            <ErrorState
              message={
                handoverQuery.error?.message ??
                "Could not load cash handovers."
              }
              onRetry={() => void handoverQuery.refetch()}
            />
          ) : handoverGroups.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
              All field cash collections have been handed over.
            </div>
          ) : (
            <div className="space-y-4">
              {handoverGroups.map((group) => (
                <div
                  key={group.receivedBy}
                  className="overflow-hidden rounded-xl border border-stone-200 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900">
                        {group.label}
                      </h3>
                      <p className="text-xs text-stone-500">
                        {group.items.length} cash receipt
                        {group.items.length === 1 ? "" : "s"} · Holding{" "}
                        <strong className="text-stone-900">
                          {formatINR(group.totalAmount)}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={receiveHandoverMutation.isPending}
                      onClick={() =>
                        void handleReceiveHandover(
                          group.items.map((item) => item.id),
                        )
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Mark Received ({formatINR(group.totalAmount)})
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-stone-100 text-left text-sm">
                      <thead className="bg-white text-xs font-semibold text-stone-500 uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Customer</th>
                          <th className="px-4 py-2.5">Reference</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                          <th className="px-4 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {group.items.map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-2.5 whitespace-nowrap text-stone-700">
                              {formatDateIN(item.paid_on)}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-stone-900">
                              {item.customers?.name ??
                                `Customer #${item.customer_id}`}
                            </td>
                            <td className="px-4 py-2.5 text-stone-600">
                              {item.reference || "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-stone-900">
                              {formatINR(item.amount)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                disabled={receiveHandoverMutation.isPending}
                                onClick={() =>
                                  void handleReceiveHandover([item.id])
                                }
                                className="min-h-[34px] rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                              >
                                Mark Received
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 4: Customer Ledger */}
      {effectiveTab === "ledger" && isOwnerOrAccountant ? (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-end">
            <div className="w-full sm:max-w-sm">
              <label
                htmlFor="ledger-customer-select"
                className="block text-xs font-medium text-stone-600"
              >
                Select Customer
              </label>
              <select
                id="ledger-customer-select"
                value={effectiveLedgerCustomerId}
                onChange={(e) =>
                  setSelectedLedgerCustomerId(Number(e.target.value))
                }
                className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
              >
                {customers.length === 0 ? (
                  <option value={0}>No customers</option>
                ) : (
                  customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedLedgerCustomer ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpeningBalCustomerId(selectedLedgerCustomer.id);
                    setOpeningBalOpen(true);
                  }}
                  className="min-h-[40px] rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  Edit Opening Balance
                </button>
                <WhatsAppShareButton
                  contact={selectedLedgerCustomer.contact}
                  label="Share Balance on WhatsApp"
                  message={formatOutstandingWhatsAppMessage({
                    customerName: selectedLedgerCustomer.name,
                    balanceDue: selectedLedgerBalance?.balance ?? 0,
                  })}
                />
              </div>
            ) : null}
          </div>

          {selectedLedgerBalance ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-stone-200 bg-white p-3.5">
                <p className="text-xs text-stone-500">Opening Balance</p>
                <p className="mt-1 text-base font-semibold text-stone-900">
                  {formatINR(selectedLedgerBalance.opening_bal)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-white p-3.5">
                <p className="text-xs text-stone-500">Delivered Orders</p>
                <p className="mt-1 text-base font-semibold text-stone-900">
                  {formatINR(selectedLedgerBalance.delivered_order_value)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-white p-3.5">
                <p className="text-xs text-stone-500">POS Credit Sales</p>
                <p className="mt-1 text-base font-semibold text-stone-900">
                  {formatINR(selectedLedgerBalance.pos_credit_sales)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-white p-3.5">
                <p className="text-xs text-stone-500">Payments Total</p>
                <p className="mt-1 text-base font-semibold text-emerald-700">
                  {formatINR(selectedLedgerBalance.payments_total)}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5">
                <p className="text-xs font-medium text-amber-900">
                  Balance Due
                </p>
                <p
                  data-testid="ledger-balance-due"
                  className="mt-1 text-lg font-bold text-amber-950"
                >
                  {formatINR(selectedLedgerBalance.balance)}
                </p>
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
              <BookOpen className="h-4 w-4 text-amber-700" />
              <h3 className="text-sm font-semibold text-stone-900">
                Chronological Statement
              </h3>
            </div>

            {ledgerQuery.isLoading ? (
              <LoadingState label="Loading ledger..." />
            ) : ledgerQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  message={
                    ledgerQuery.error?.message ??
                    "Could not load customer ledger."
                  }
                  onRetry={() => void ledgerQuery.refetch()}
                />
              </div>
            ) : (ledgerQuery.data ?? []).length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-stone-500">
                No ledger transactions found for this customer.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3 text-right">Debit</th>
                      <th className="px-4 py-3 text-right">Credit</th>
                      <th className="px-4 py-3 text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(ledgerQuery.data ?? []).map((entry) => (
                      <tr
                        key={`${entry.entry_type}-${entry.entry_id}-${entry.sort_order}`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                          {formatDateIN(entry.entry_date)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
                            <IndianRupee className="h-3 w-3" />
                            {LEDGER_TYPE_LABELS[entry.entry_type ?? ""] ??
                              entry.entry_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-stone-900">
                          {entry.reference}
                        </td>
                        <td className="px-4 py-3 text-right text-stone-800">
                          {Number(entry.debit ?? 0) > 0
                            ? formatINR(entry.debit)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700">
                          {Number(entry.credit ?? 0) > 0
                            ? formatINR(entry.credit)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-stone-900">
                          {formatINR(entry.running_balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Dialogs */}
      <RecordPaymentDialog
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        role={role}
        customers={customers}
        balances={balancesQuery.data ?? []}
        onSubmitPayment={handleRecordPayment}
        submitting={recordPaymentMutation.isPending}
      />

      {isOwnerOrAccountant ? (
        <>
          <AllocatePaymentDialog
            open={Boolean(allocateTarget)}
            onClose={() => setAllocateTarget(null)}
            payment={allocateTarget}
            role={role}
            onSubmitAllocate={handleAllocatePayment}
            submitting={allocatePaymentMutation.isPending}
          />
          <OpeningBalanceDialog
            open={openingBalOpen}
            onClose={() => {
              setOpeningBalOpen(false);
              setOpeningBalCustomerId(undefined);
            }}
            customers={customers}
            defaultCustomerId={openingBalCustomerId}
            onSubmitOpeningBalance={handleOpeningBalance}
            submitting={setOpeningBalanceMutation.isPending}
          />
        </>
      ) : null}
    </div>
  );
}
