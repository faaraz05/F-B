import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Split,
  Trash2,
  User,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import type { CreatePosSaleResult, PosSaleRecord } from "./api";
import {
  useCreatePosSale,
  usePosCashClosings,
  usePosCheckCredit,
  usePosCustomerBalances,
  usePosCustomerPrices,
  usePosCustomers,
  usePosProducts,
  usePosSales,
  useVoidPosSale,
} from "./hooks";
import {
  canAccessPos,
  canVoidPosSale,
  computePaymentsTotal,
  computePosLineTotal,
  computePosTotal,
  createIdempotencyKey,
  PosSaleSchema,
  resolveCustomerOrStandardPrice,
  roundMoney,
  type PosPaymentMode,
  type PosPayStatus,
  type VoidPosSaleValues,
} from "./schemas";
import { VoidSaleDialog } from "./VoidSaleDialog";

interface CartLine {
  product_id: number;
  qty: number;
}

interface PaymentRowState {
  id: string;
  mode: PosPaymentMode;
  amount: string;
}

type BillsFilter = "all" | "today";

const PAY_STATUS_BADGE: Record<PosPayStatus, string> = {
  paid: "bg-emerald-100 text-emerald-900",
  partial: "bg-amber-100 text-amber-900",
  unpaid: "bg-sky-100 text-sky-900",
  void: "bg-red-100 text-red-900",
};

function makePaymentRow(mode: PosPaymentMode, amount = ""): PaymentRowState {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    mode,
    amount,
  };
}

export function PosPage() {
  const { profile } = useAuth();
  const hasAccess = canAccessPos(profile?.role);
  const today = todayIST();

  // Quick Sale state
  const [customerMode, setCustomerMode] = useState<"walk-in" | "customer">(
    "walk-in",
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(
    null,
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustomerList, setShowCustomerList] = useState(false);

  const [cartItems, setCartItems] = useState<CartLine[]>([]);
  const [paymentRows, setPaymentRows] = useState<PaymentRowState[]>([]);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [lastSavedSale, setLastSavedSale] =
    useState<CreatePosSaleResult | null>(null);

  // Stable per-attempt UUID: reset only on new sale / success, reused on retry
  const attemptIdRef = useRef<string>(createIdempotencyKey());

  // Bills state
  const [billsFilter, setBillsFilter] = useState<BillsFilter>("all");
  const [voidTarget, setVoidTarget] = useState<PosSaleRecord | null>(null);

  // Queries (only enabled when role is owner or accountant)
  const productsQuery = usePosProducts(hasAccess);
  const customersQuery = usePosCustomers(hasAccess);
  const customerBalancesQuery = usePosCustomerBalances(hasAccess);
  const customerPricesQuery = usePosCustomerPrices(
    selectedCustomerId,
    hasAccess,
  );
  const salesQuery = usePosSales(hasAccess);
  const cashClosingsQuery = usePosCashClosings(hasAccess);

  const createSaleMutation = useCreatePosSale();
  const voidSaleMutation = useVoidPosSale();

  const products = useMemo(
    () => productsQuery.data ?? [],
    [productsQuery.data],
  );
  const activeProducts = useMemo(
    () => products.filter((p) => p.active),
    [products],
  );
  const customers = useMemo(
    () => customersQuery.data ?? [],
    [customersQuery.data],
  );
  const activeCustomers = useMemo(
    () => customers.filter((c) => c.active),
    [customers],
  );
  const customerPrices = useMemo(
    () => customerPricesQuery.data ?? [],
    [customerPricesQuery.data],
  );
  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data]);

  const closedDates = useMemo(
    () => new Set((cashClosingsQuery.data ?? []).map((c) => c.closing_date)),
    [cashClosingsQuery.data],
  );
  const isTodayClosed = closedDates.has(today);

  const balanceByCustomerId = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of customerBalancesQuery.data ?? []) {
      if (row.customer_id !== null) {
        map.set(row.customer_id, Number(row.balance ?? 0));
      }
    }
    return map;
  }, [customerBalancesQuery.data]);

  const selectedCustomer = useMemo(
    () =>
      selectedCustomerId !== null
        ? (customers.find((c) => c.id === selectedCustomerId) ?? null)
        : null,
    [customers, selectedCustomerId],
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const list = activeCustomers.length > 0 ? activeCustomers : customers;
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.contact ?? "").toLowerCase().includes(q),
    );
  }, [activeCustomers, customers, customerSearch]);

  const productById = useMemo(() => {
    const map = new Map<number, (typeof products)[number]>();
    for (const product of products) {
      map.set(product.id, product);
    }
    return map;
  }, [products]);

  const resolvedPriceByProductId = useMemo(() => {
    const map = new Map<
      number,
      { unitPrice: number; source: "customer" | "standard" }
    >();
    const hasCustomer = selectedCustomerId !== null;
    for (const product of products) {
      map.set(
        product.id,
        resolveCustomerOrStandardPrice({
          productId: product.id,
          standardPrice: Number(product.price),
          customerPrices,
          hasCustomer,
        }),
      );
    }
    return map;
  }, [products, customerPrices, selectedCustomerId]);

  const cartLinesWithDetails = useMemo(() => {
    return cartItems.map((item) => {
      const product = productById.get(item.product_id);
      const priceInfo = resolvedPriceByProductId.get(item.product_id) ?? {
        unitPrice: Number(product?.price ?? 0),
        source: "standard" as const,
      };
      const lineTotal = computePosLineTotal(item.qty, priceInfo.unitPrice);
      return {
        product_id: item.product_id,
        name: product?.name ?? `Product #${item.product_id}`,
        qty: item.qty,
        unit_price: priceInfo.unitPrice,
        priceSource: priceInfo.source,
        lineTotal,
      };
    });
  }, [cartItems, productById, resolvedPriceByProductId]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cartItems) {
      map.set(item.product_id, item.qty);
    }
    return map;
  }, [cartItems]);

  const billTotal = useMemo(
    () => computePosTotal(cartLinesWithDetails),
    [cartLinesWithDetails],
  );

  const parsedPaymentAmounts = useMemo(
    () =>
      paymentRows.map((row) => ({
        mode: row.mode,
        amount: Number(row.amount || 0),
      })),
    [paymentRows],
  );

  const paidTotal = useMemo(
    () => computePaymentsTotal(parsedPaymentAmounts),
    [parsedPaymentAmounts],
  );

  const unpaidBalance = useMemo(
    () => roundMoney(Math.max(billTotal - paidTotal, 0)),
    [billTotal, paidTotal],
  );

  const changeAmount = useMemo(
    () => roundMoney(Math.max(paidTotal - billTotal, 0)),
    [billTotal, paidTotal],
  );

  const creditCheckQuery = usePosCheckCredit(
    selectedCustomerId,
    unpaidBalance,
    hasAccess,
  );

  const visibleSales = useMemo(() => {
    if (billsFilter === "today") {
      return sales.filter((s) => s.sale_date === today);
    }
    return sales;
  }, [sales, billsFilter, today]);

  if (!hasAccess) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h1 className="text-base font-semibold">Access Restricted</h1>
            <p className="mt-1 text-sm text-amber-900">
              POS counter billing and bill voiding are accessible to Owner and
              Accountant roles only.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const initialLoading =
    productsQuery.isLoading ||
    customersQuery.isLoading ||
    salesQuery.isLoading;

  const primaryError =
    productsQuery.error ?? customersQuery.error ?? salesQuery.error;

  if (initialLoading) {
    return <LoadingState label="Loading POS counter..." />;
  }

  if (primaryError) {
    return (
      <ErrorState
        message={
          primaryError instanceof Error
            ? primaryError.message
            : "Could not load POS data."
        }
        onRetry={() => {
          void productsQuery.refetch();
          void customersQuery.refetch();
          void salesQuery.refetch();
          void cashClosingsQuery.refetch();
        }}
      />
    );
  }

  // Handlers
  const handleSelectWalkIn = () => {
    setCustomerMode("walk-in");
    setSelectedCustomerId(null);
    setShowCustomerList(false);
    setCustomerSearch("");
    setSaleError(null);
  };

  const handleSelectCustomerMode = () => {
    setCustomerMode("customer");
    if (selectedCustomerId === null) {
      setShowCustomerList(true);
    }
    setSaleError(null);
  };

  const handlePickCustomer = (customerId: number) => {
    setCustomerMode("customer");
    setSelectedCustomerId(customerId);
    setShowCustomerList(false);
    setCustomerSearch("");
    setSaleError(null);
  };

  const handleTapProduct = (productId: number) => {
    setSaleError(null);
    setCartItems((prev) => {
      const existing = prev.find((item) => item.product_id === productId);
      if (existing) {
        return prev.map((item) =>
          item.product_id === productId
            ? { ...item, qty: item.qty + 1 }
            : item,
        );
      }
      return [...prev, { product_id: productId, qty: 1 }];
    });
  };

  const handleSetItemQty = (productId: number, nextQty: number) => {
    setSaleError(null);
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      setCartItems((prev) =>
        prev.filter((item) => item.product_id !== productId),
      );
      return;
    }
    const wholeQty = Math.floor(nextQty);
    setCartItems((prev) =>
      prev.map((item) =>
        item.product_id === productId ? { ...item, qty: wholeQty } : item,
      ),
    );
  };

  const handleRemoveItem = (productId: number) => {
    setSaleError(null);
    setCartItems((prev) =>
      prev.filter((item) => item.product_id !== productId),
    );
  };

  const handleFullCash = () => {
    setSaleError(null);
    setPaymentRows([
      makePaymentRow("cash", billTotal > 0 ? billTotal.toFixed(2) : ""),
    ]);
  };

  const handleFullUpi = () => {
    setSaleError(null);
    setPaymentRows([
      makePaymentRow("UPI", billTotal > 0 ? billTotal.toFixed(2) : ""),
    ]);
  };

  const handleSplitCashUpi = () => {
    setSaleError(null);
    if (paymentRows.length === 1) {
      const first = paymentRows[0];
      const firstAmt = Number(first.amount || 0);
      if (firstAmt > 0 && firstAmt < billTotal) {
        const remaining = roundMoney(billTotal - firstAmt);
        const secondMode: PosPaymentMode =
          first.mode === "cash" ? "UPI" : "cash";
        setPaymentRows([
          first,
          makePaymentRow(secondMode, remaining.toFixed(2)),
        ]);
        return;
      }
    }
    setPaymentRows([makePaymentRow("cash", ""), makePaymentRow("UPI", "")]);
  };

  const handleFullCredit = () => {
    setSaleError(null);
    setPaymentRows([]);
  };

  const handleAddPaymentRow = () => {
    setSaleError(null);
    const defaultMode: PosPaymentMode =
      paymentRows.some((r) => r.mode === "cash") &&
      !paymentRows.some((r) => r.mode === "UPI")
        ? "UPI"
        : "cash";
    const remaining = unpaidBalance > 0 ? unpaidBalance.toFixed(2) : "";
    setPaymentRows((prev) => [...prev, makePaymentRow(defaultMode, remaining)]);
  };

  const handlePaymentRowChange = (
    id: string,
    patch: Partial<Pick<PaymentRowState, "mode" | "amount">>,
  ) => {
    setSaleError(null);
    setPaymentRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  const handleRemovePaymentRow = (id: string) => {
    setSaleError(null);
    setPaymentRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleResetNewSale = () => {
    attemptIdRef.current = createIdempotencyKey();
    setCartItems([]);
    setPaymentRows([]);
    setSelectedCustomerId(null);
    setCustomerMode("walk-in");
    setShowCustomerList(false);
    setCustomerSearch("");
    setSaleError(null);
  };

  const handleCompleteSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSaleMutation.isPending) return;
    setSaleError(null);

    const candidatePayments = paymentRows
      .filter((row) => row.amount.trim() !== "")
      .map((row) => ({
        mode: row.mode,
        amount: row.amount,
      }));

    const parsed = PosSaleSchema.safeParse({
      customer_id: customerMode === "customer" ? selectedCustomerId : null,
      items: cartLinesWithDetails.map((line) => ({
        product_id: line.product_id,
        qty: line.qty,
        unit_price: line.unit_price,
      })),
      payments: candidatePayments,
    });

    if (!parsed.success) {
      setSaleError(
        parsed.error.issues[0]?.message ??
          "Check bill items and payments before saving.",
      );
      return;
    }

    try {
      const result = await createSaleMutation.mutateAsync({
        values: parsed.data,
        clientRequestId: attemptIdRef.current,
      });
      setLastSavedSale(result);
      handleResetNewSale();
    } catch (err) {
      // Keep attemptIdRef.current unchanged on failure so retry reuses the same client_request_id
      setSaleError(
        err instanceof Error ? err.message : "Could not complete sale.",
      );
    }
  };

  const handleVoidConfirm = async (values: VoidPosSaleValues) => {
    await voidSaleMutation.mutateAsync(values);
  };

  const selectedCustomerBalance =
    selectedCustomerId !== null
      ? (balanceByCustomerId.get(selectedCustomerId) ?? 0)
      : 0;
  const creditCheck = creditCheckQuery.data;
  const showCreditWarning =
    selectedCustomerId !== null && Boolean(creditCheck?.would_exceed);

  return (
    <div className="space-y-6 pb-8">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
            POS Counter
          </h1>
          <p className="mt-0.5 text-sm text-stone-600">
            Tap products to build the bill, choose Walk-in or Customer, split
            Cash/UPI, and complete in one tap.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetNewSale}
          disabled={createSaleMutation.isPending}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" />
          New / Clear Bill
        </button>
      </div>

      {/* Closed Day Banner */}
      {isTodayClosed ? (
        <div
          role="status"
          data-testid="pos-day-closed-banner"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Cash closing completed for {formatDateIN(today)}
            </p>
            <p className="mt-0.5 text-xs text-amber-900">
              New POS sales cannot be recorded on a closed date.
            </p>
          </div>
        </div>
      ) : null}

      {/* Last Saved Bill Banner */}
      {lastSavedSale ? (
        <div
          role="status"
          data-testid="pos-last-saved-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div className="text-sm">
              <p className="font-semibold">
                Saved {lastSavedSale.bill_no} · Total{" "}
                {formatINR(lastSavedSale.total)}
              </p>
              <p className="mt-0.5 text-xs text-emerald-800">
                Paid: {formatINR(lastSavedSale.paid_amount)}
                {lastSavedSale.credit_amount > 0
                  ? ` · Credit: ${formatINR(lastSavedSale.credit_amount)}`
                  : ""}
                {lastSavedSale.credit_warning
                  ? " · Note: Customer credit limit exceeded"
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastSavedSale(null)}
            className="min-h-[44px] px-3 text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Single-page Quick Sale Workspace */}
      <form
        onSubmit={handleCompleteSale}
        noValidate
        className="grid gap-5 lg:grid-cols-12"
      >
        {/* Left Column: Customer Selector & Product Tap Grid */}
        <div className="space-y-5 lg:col-span-7">
          {/* Customer / Walk-in Card */}
          <section className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold tracking-wide text-stone-700 uppercase">
                1. Customer Type
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSelectWalkIn}
                  aria-pressed={customerMode === "walk-in"}
                  className={cn(
                    "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors",
                    customerMode === "walk-in"
                      ? "border-amber-700 bg-amber-700 text-white"
                      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
                  )}
                >
                  <User className="h-4 w-4" />
                  Walk-in
                </button>
                <button
                  type="button"
                  onClick={handleSelectCustomerMode}
                  aria-pressed={customerMode === "customer"}
                  className={cn(
                    "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors",
                    customerMode === "customer"
                      ? "border-amber-700 bg-amber-700 text-white"
                      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
                  )}
                >
                  <UserCheck className="h-4 w-4" />
                  Linked Customer
                </button>
              </div>
            </div>

            {customerMode === "walk-in" ? (
              <p className="mt-2.5 text-xs text-stone-500">
                Walk-in counter sale: must be paid in full by Cash and/or UPI.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {selectedCustomer && !showCustomerList ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                    <div>
                      <p className="text-sm font-bold text-stone-900">
                        {selectedCustomer.name}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-600">
                        Current Balance:{" "}
                        <span
                          data-testid="pos-customer-balance"
                          className="font-semibold text-stone-900"
                        >
                          {formatINR(selectedCustomerBalance)}
                        </span>
                        {Number(selectedCustomer.credit_limit) > 0
                          ? ` · Credit Limit: ${formatINR(selectedCustomer.credit_limit)}`
                          : " · No credit limit set"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCustomerList(true)}
                      className="min-h-[44px] rounded-lg border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      Change Customer
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="pos-customer-search"
                        type="search"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search customer by name or phone..."
                        aria-label="Search customer"
                        className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                      />
                    </div>
                    <div
                      role="listbox"
                      aria-label="Customer list"
                      className="max-h-52 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200 bg-white"
                    >
                      {filteredCustomers.length === 0 ? (
                        <p className="px-3 py-4 text-center text-xs text-stone-500">
                          No customers match &ldquo;{customerSearch}&rdquo;.
                        </p>
                      ) : (
                        filteredCustomers.map((cust) => {
                          const bal = balanceByCustomerId.get(cust.id) ?? 0;
                          const isSelected = selectedCustomerId === cust.id;
                          return (
                            <button
                              key={cust.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => handlePickCustomer(cust.id)}
                              className={cn(
                                "flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors",
                                isSelected
                                  ? "bg-amber-50 font-semibold text-amber-950"
                                  : "hover:bg-stone-50",
                              )}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-stone-900">
                                  {cust.name}
                                </p>
                                {cust.contact ? (
                                  <p className="text-xs text-stone-500">
                                    {cust.contact}
                                  </p>
                                ) : null}
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-xs font-semibold text-stone-800">
                                  Bal: {formatINR(bal)}
                                </p>
                                {Number(cust.credit_limit) > 0 ? (
                                  <p className="text-[11px] text-stone-500">
                                    Limit: {formatINR(cust.credit_limit)}
                                  </p>
                                ) : null}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Non-blocking Credit Limit Warning from check_credit */}
                {showCreditWarning && creditCheck ? (
                  <div
                    role="alert"
                    data-testid="pos-credit-warning"
                    className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-semibold">
                        Credit limit warning (sale is still allowed)
                      </p>
                      <p className="mt-0.5 text-amber-900">
                        Current due {formatINR(creditCheck.balance)} + unpaid
                        bill {formatINR(unpaidBalance)} ={" "}
                        {formatINR(creditCheck.balance + unpaidBalance)},
                        exceeding limit of {formatINR(creditCheck.limit)}.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Product Tap Grid */}
          <section className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold tracking-wide text-stone-700 uppercase">
                2. Tap Products
              </h2>
              {customerPricesQuery.isFetching ? (
                <span className="text-xs text-stone-500">
                  Loading customer prices...
                </span>
              ) : null}
            </div>

            {activeProducts.length === 0 ? (
              <p className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-center text-sm text-stone-500">
                No active products available.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {activeProducts.map((product) => {
                  const priceInfo = resolvedPriceByProductId.get(
                    product.id,
                  ) ?? {
                    unitPrice: Number(product.price),
                    source: "standard" as const,
                  };
                  const inCartQty = cartQtyByProductId.get(product.id) ?? 0;

                  return (
                    <button
                      key={product.id}
                      type="button"
                      data-testid={`pos-product-tile-${product.id}`}
                      onClick={() => handleTapProduct(product.id)}
                      className={cn(
                        "relative flex min-h-[82px] flex-col justify-between rounded-xl border p-3 text-left transition-all active:scale-[0.98]",
                        inCartQty > 0
                          ? "border-amber-600 bg-amber-50/70 shadow-xs"
                          : "border-stone-200 bg-stone-50 hover:border-amber-400 hover:bg-amber-50/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-sm font-bold text-stone-900">
                          {product.name}
                        </span>
                        {inCartQty > 0 ? (
                          <span className="inline-flex min-w-[24px] items-center justify-center rounded-full bg-amber-700 px-1.5 py-0.5 text-xs font-bold text-white">
                            {inCartQty}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-stone-800">
                          {formatINR(priceInfo.unitPrice)}
                        </span>
                        {priceInfo.source === "customer" ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                            Cust price
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Bill Lines, Split Payments & Complete Sale */}
        <div className="space-y-4 lg:col-span-5">
          <section className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-amber-700" />
                <h2 className="text-sm font-bold tracking-wide text-stone-700 uppercase">
                  3. Current Bill
                </h2>
              </div>
              <span className="text-xs font-medium text-stone-500">
                {cartLinesWithDetails.length} item
                {cartLinesWithDetails.length === 1 ? "" : "s"}
              </span>
            </div>

            {cartLinesWithDetails.length === 0 ? (
              <div className="py-8 text-center text-sm text-stone-500">
                Tap a product tile to start billing.
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {cartLinesWithDetails.map((line) => (
                  <div
                    key={line.product_id}
                    data-testid={`pos-cart-line-${line.product_id}`}
                    className="flex flex-col gap-2 py-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-stone-900">
                          {line.name}
                        </p>
                        <p className="text-xs text-stone-500">
                          {formatINR(line.unit_price)} / pc
                          {line.priceSource === "customer"
                            ? " (Customer price)"
                            : ""}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-stone-900">
                        {formatINR(line.lineTotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Decrease ${line.name} quantity`}
                          onClick={() =>
                            handleSetItemQty(line.product_id, line.qty - 1)
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          aria-label={`${line.name} quantity`}
                          value={line.qty}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (e.target.value === "") return;
                            handleSetItemQty(line.product_id, val);
                          }}
                          className="min-h-[44px] w-20 rounded-lg border border-stone-300 bg-white px-2 text-center text-sm font-bold text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Increase ${line.name} quantity`}
                          onClick={() =>
                            handleSetItemQty(line.product_id, line.qty + 1)
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${line.name}`}
                        onClick={() => handleRemoveItem(line.product_id)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Bill Total */}
            <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <span className="text-sm font-semibold text-stone-700">
                Bill Total
              </span>
              <span
                data-testid="pos-bill-total"
                className="text-xl font-extrabold text-stone-900"
              >
                {formatINR(billTotal)}
              </span>
            </div>

            {/* Payments Section */}
            <div className="mt-4 space-y-3 border-t border-stone-200 pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold tracking-wide text-stone-700 uppercase">
                  4. Payment
                </h3>
                <button
                  type="button"
                  onClick={handleAddPaymentRow}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Row
                </button>
              </div>

              {/* One-tap quick payment presets */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleFullCash}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <Banknote className="h-4 w-4" />
                  Full Cash
                </button>
                <button
                  type="button"
                  onClick={handleFullUpi}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-900 hover:bg-sky-100"
                >
                  <Smartphone className="h-4 w-4" />
                  Full UPI
                </button>
                <button
                  type="button"
                  onClick={handleSplitCashUpi}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 text-xs font-bold text-stone-800 hover:bg-stone-100"
                >
                  <Split className="h-4 w-4" />
                  Split Cash + UPI
                </button>
                {customerMode === "customer" && selectedCustomerId !== null ? (
                  <button
                    type="button"
                    onClick={handleFullCredit}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    Full Credit (₹0)
                  </button>
                ) : null}
              </div>

              {/* Payment rows */}
              {paymentRows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 py-2.5 text-xs text-stone-600">
                  {customerMode === "customer"
                    ? "No payment entered — entire bill will be recorded on customer credit."
                    : "Tap Full Cash, Full UPI, or Add Row to enter payment."}
                </p>
              ) : (
                <div className="space-y-2">
                  {paymentRows.map((row, idx) => (
                    <div
                      key={row.id}
                      data-testid={`pos-payment-row-${idx}`}
                      className="flex items-center gap-2"
                    >
                      <select
                        aria-label={`Payment mode ${idx + 1}`}
                        value={row.mode}
                        onChange={(e) =>
                          handlePaymentRowChange(row.id, {
                            mode: e.target.value as PosPaymentMode,
                          })
                        }
                        className="min-h-[44px] w-28 rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                      >
                        <option value="cash">Cash</option>
                        <option value="UPI">UPI</option>
                      </select>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        aria-label={`Payment amount ${idx + 1}`}
                        placeholder="0.00"
                        value={row.amount}
                        onChange={(e) =>
                          handlePaymentRowChange(row.id, {
                            amount: e.target.value,
                          })
                        }
                        className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-right text-sm font-bold text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                      />

                      <button
                        type="button"
                        aria-label={`Remove payment ${idx + 1}`}
                        onClick={() => handleRemovePaymentRow(row.id)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Live Paid / Balance Due / Change Indicator */}
              <div
                data-testid="pos-payment-status"
                className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between font-medium text-stone-700">
                  <span>Paid Amount</span>
                  <span className="font-bold text-stone-900">
                    {formatINR(paidTotal)}
                  </span>
                </div>
                {billTotal > 0 ? (
                  <div className="mt-1 flex items-center justify-between">
                    {changeAmount > 0 ? (
                      <>
                        <span className="font-semibold text-emerald-800">
                          Change to return
                        </span>
                        <span className="font-bold text-emerald-800">
                          {formatINR(changeAmount)}
                        </span>
                      </>
                    ) : unpaidBalance > 0 ? (
                      customerMode === "walk-in" ? (
                        <>
                          <span className="font-semibold text-red-700">
                            Balance due (walk-in must pay full)
                          </span>
                          <span className="font-bold text-red-700">
                            {formatINR(unpaidBalance)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-semibold text-amber-800">
                            Credit balance (added to customer due)
                          </span>
                          <span className="font-bold text-amber-900">
                            {formatINR(unpaidBalance)}
                          </span>
                        </>
                      )
                    ) : (
                      <>
                        <span className="font-semibold text-emerald-800">
                          Status
                        </span>
                        <span className="font-bold text-emerald-800">
                          Paid in full
                        </span>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            {saleError ? (
              <div
                role="alert"
                data-testid="pos-sale-error"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
              >
                {saleError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={createSaleMutation.isPending}
              className="mt-4 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-5 py-3 text-base font-bold text-white shadow-sm hover:bg-amber-800 active:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createSaleMutation.isPending
                ? "Saving Sale..."
                : "Complete Sale"}
            </button>
          </section>
        </div>
      </form>

      {/* Today's & Recent Bills Section */}
      <section className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-amber-700" />
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Today&apos;s &amp; Recent Bills
              </h2>
              <p className="text-xs text-stone-500">
                {profile?.role === "owner"
                  ? "Owner can void any active bill with a mandatory reason."
                  : "Accountant can void only today's unclosed bills (D-05)."}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setBillsFilter("all")}
              aria-pressed={billsFilter === "all"}
              className={cn(
                "min-h-[44px] rounded-lg border px-3.5 text-xs font-semibold",
                billsFilter === "all"
                  ? "border-amber-700 bg-amber-700 text-white"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
              )}
            >
              All Recent ({sales.length})
            </button>
            <button
              type="button"
              onClick={() => setBillsFilter("today")}
              aria-pressed={billsFilter === "today"}
              className={cn(
                "min-h-[44px] rounded-lg border px-3.5 text-xs font-semibold",
                billsFilter === "today"
                  ? "border-amber-700 bg-amber-700 text-white"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
              )}
            >
              Today ({sales.filter((s) => s.sale_date === today).length})
            </button>
          </div>
        </div>

        {visibleSales.length === 0 ? (
          <p className="rounded-lg border border-stone-200 bg-stone-50 py-8 text-center text-sm text-stone-500">
            No POS bills found for the selected view.
          </p>
        ) : (
          <div className="divide-y divide-stone-200">
            {visibleSales.map((sale) => {
              const isClosedDay = closedDates.has(sale.sale_date);
              const isToday = sale.sale_date === today;
              const voidAllowed = canVoidPosSale({
                role: profile?.role,
                saleDate: sale.sale_date,
                payStatus: sale.pay_status,
                today,
                isSaleDateClosed: isClosedDay,
              });

              return (
                <article
                  key={sale.id}
                  data-testid={`pos-bill-row-${sale.id}`}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-stone-900">
                        {sale.bill_no}
                      </span>
                      <span className="text-xs font-medium text-stone-600">
                        {formatDateIN(sale.sale_date)}
                      </span>
                      {isToday ? (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-800">
                          Today
                        </span>
                      ) : null}
                      {isClosedDay ? (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                          Day Closed
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-bold uppercase",
                          PAY_STATUS_BADGE[sale.pay_status],
                        )}
                      >
                        {sale.pay_status}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-stone-800">
                      {sale.customers?.name ?? "Walk-in"}
                      {" · "}
                      <span className="font-bold text-stone-900">
                        {formatINR(sale.total)}
                      </span>
                      {sale.credit_amount > 0 ? (
                        <span className="text-xs font-semibold text-amber-800">
                          {" "}
                          (Paid {formatINR(sale.paid_amount)}, Credit{" "}
                          {formatINR(sale.credit_amount)})
                        </span>
                      ) : null}
                    </p>

                    <p className="text-xs text-stone-600">
                      {sale.pos_sale_items
                        .map(
                          (item) =>
                            `${item.products?.name ?? `Product #${item.product_id}`} × ${item.qty}`,
                        )
                        .join(", ")}
                      {sale.pos_payments.length > 0
                        ? ` · ${sale.pos_payments
                            .map(
                              (p) =>
                                `${p.mode === "UPI" ? "UPI" : "Cash"} ${formatINR(p.amount)}`,
                            )
                            .join(" + ")}`
                        : ""}
                    </p>

                    {sale.pay_status === "void" && sale.void_reason ? (
                      <p className="text-xs font-medium text-red-700">
                        Voided
                        {sale.voided_on
                          ? ` on ${formatDateIN(sale.voided_on)}`
                          : ""}
                        : {sale.void_reason}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {sale.pay_status !== "void" ? (
                      <div className="flex flex-col items-end gap-1">
                        <button
                          type="button"
                          disabled={!voidAllowed}
                          onClick={() => setVoidTarget(sale)}
                          aria-label={`Void ${sale.bill_no}`}
                          title={
                            voidAllowed
                              ? `Void ${sale.bill_no}`
                              : isClosedDay
                                ? "Only Owner can void a bill from a closed day"
                                : "Accountant can only void today's open-day bills"
                          }
                          className={cn(
                            "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold",
                            voidAllowed
                              ? "border-red-300 bg-white text-red-700 hover:bg-red-50"
                              : "cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400",
                          )}
                        >
                          <XCircle className="h-4 w-4" />
                          Void
                        </button>
                        {!voidAllowed && profile?.role === "accountant" ? (
                          <span className="text-[11px] text-stone-500">
                            {isClosedDay
                              ? "Closed day (Owner only)"
                              : "Past day (Owner only)"}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <VoidSaleDialog
        sale={voidTarget}
        today={today}
        isSaleDateClosed={
          voidTarget ? closedDates.has(voidTarget.sale_date) : false
        }
        onClose={() => setVoidTarget(null)}
        onConfirmVoid={handleVoidConfirm}
        submitting={voidSaleMutation.isPending}
      />
    </div>
  );
}
