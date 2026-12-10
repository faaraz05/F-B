import { Calculator, History, Receipt, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { todayIST } from "../../lib/format";
import { ClosingHistoryTab } from "./ClosingHistoryTab";
import { DailyClosingTab } from "./DailyClosingTab";
import { ExpensesTab } from "./ExpensesTab";
import { useCashClosings, useStaffNameMap } from "./hooks";

type CashTab = "closing" | "expenses" | "history";

export function CashPage() {
  const { profile } = useAuth();
  const hasAccess =
    profile?.role === "owner" || profile?.role === "accountant";

  const [activeTab, setActiveTab] = useState<CashTab>("closing");
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIST());

  const closingsQuery = useCashClosings(hasAccess);
  const staffMapQuery = useStaffNameMap(profile, hasAccess);

  const closings = useMemo(
    () => closingsQuery.data ?? [],
    [closingsQuery.data],
  );
  const staffMap = useMemo(
    () => staffMapQuery.data ?? new Map<string, string>(),
    [staffMapQuery.data],
  );

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-red-900">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-2 text-lg font-semibold">Access Restricted</h1>
          <p className="mt-1 text-sm text-red-800">
            Daily cash closing and expense management are restricted to Owner
            and Accountant accounts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
            Cash Closing & Expenses
          </h1>
          <p className="mt-0.5 text-sm text-stone-600">
            Reconcile daily drawer cash, record operating expenses, and review
            closing history.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Cash and Expenses sections"
        className="flex flex-wrap gap-2 border-b border-stone-200 pb-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "closing"}
          onClick={() => setActiveTab("closing")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "closing"
              ? "bg-amber-700 text-white"
              : "bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          <Calculator className="h-4 w-4" />
          Daily Cash Closing
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "expenses"}
          onClick={() => setActiveTab("expenses")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "expenses"
              ? "bg-amber-700 text-white"
              : "bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          <Receipt className="h-4 w-4" />
          Expenses & Categories
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          onClick={() => setActiveTab("history")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "history"
              ? "bg-amber-700 text-white"
              : "bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          <History className="h-4 w-4" />
          Closing History
        </button>
      </div>

      {closingsQuery.isLoading ? (
        <LoadingState label="Loading cash records..." />
      ) : closingsQuery.isError ? (
        <ErrorState
          message={
            closingsQuery.error instanceof Error
              ? closingsQuery.error.message
              : "Failed to load cash closings."
          }
          onRetry={() => void closingsQuery.refetch()}
        />
      ) : (
        <>
          {activeTab === "closing" ? (
            <DailyClosingTab
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              closings={closings}
              staffMap={staffMap}
              currentProfile={profile}
            />
          ) : null}

          {activeTab === "expenses" ? (
            <ExpensesTab staffMap={staffMap} currentProfile={profile} />
          ) : null}

          {activeTab === "history" ? (
            <ClosingHistoryTab
              closings={closings}
              staffMap={staffMap}
              currentProfile={profile}
              onSelectDate={(date) => {
                setSelectedDate(date);
                setActiveTab("closing");
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
