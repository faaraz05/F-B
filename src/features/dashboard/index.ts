export { DashboardPage } from "./DashboardPage";
export { fetchDashboardSummary } from "./api";
export { dashboardKeys, useDashboardSummary } from "./hooks";
export {
  canAccessDashboard,
  computeAgeingDistribution,
  computeSalesSplitPercentages,
  DashboardSummarySchema,
  DateRangeSchema,
  hasAnyReminder,
  resolveDateRangeForPreset,
  type AgeingSummary,
  type CollectionByMode,
  type DashboardReminders,
  type DashboardSummary,
  type DateFilterPreset,
  type DateRangeInput,
  type DayCashPosition,
  type ExpenseByCategory,
  type GrossMarginProduct,
  type PnlSummary,
  type SalesTrendPoint,
  type TopCustomerByDues,
  type TopCustomerBySales,
  type WastageAndDamaged,
} from "./schemas";
