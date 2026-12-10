import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./app/AppLayout";
import { AuthProvider, useAuth } from "./app/auth";
import { RequireAuth, RequireRole } from "./app/guards";
import { HomePage } from "./app/HomePage";
import { LoginPage } from "./app/LoginPage";
import { getDefaultRouteForRole, NAV_ITEMS } from "./app/navConfig";
import { LoadingState } from "./components/LoadingState";
import { ToastProvider } from "./components/Toast";

const CustomersPage = lazy(() =>
  import("./features/customers/CustomersPage").then((m) => ({
    default: m.CustomersPage,
  })),
);
const CustomerDetailPage = lazy(() =>
  import("./features/customers/CustomerDetailPage").then((m) => ({
    default: m.CustomerDetailPage,
  })),
);
const CustomerPricesPage = lazy(() =>
  import("./features/customers/CustomerPricesPage").then((m) => ({
    default: m.CustomerPricesPage,
  })),
);
const DeliveryPage = lazy(() =>
  import("./features/delivery/DeliveryPage").then((m) => ({
    default: m.DeliveryPage,
  })),
);
const EmployeesPage = lazy(() =>
  import("./features/employees/EmployeesPage").then((m) => ({
    default: m.EmployeesPage,
  })),
);
const ActivityLogPage = lazy(() =>
  import("./features/employees/ActivityLogPage").then((m) => ({
    default: m.ActivityLogPage,
  })),
);
const OrdersPage = lazy(() =>
  import("./features/orders/OrdersPage").then((m) => ({
    default: m.OrdersPage,
  })),
);
const OrderDetailPage = lazy(() =>
  import("./features/orders/OrderDetailPage").then((m) => ({
    default: m.OrderDetailPage,
  })),
);
const DailyOrderSummaryPage = lazy(() =>
  import("./features/orders/DailyOrderSummaryPage").then((m) => ({
    default: m.DailyOrderSummaryPage,
  })),
);
const CashPage = lazy(() =>
  import("./features/cash/CashPage").then((m) => ({
    default: m.CashPage,
  })),
);
const PaymentsPage = lazy(() =>
  import("./features/payments/PaymentsPage").then((m) => ({
    default: m.PaymentsPage,
  })),
);
const PosPage = lazy(() =>
  import("./features/pos/PosPage").then((m) => ({
    default: m.PosPage,
  })),
);
const ProductsPage = lazy(() =>
  import("./features/products/ProductsPage").then((m) => ({
    default: m.ProductsPage,
  })),
);
const ProductDetailPage = lazy(() =>
  import("./features/products/ProductDetailPage").then((m) => ({
    default: m.ProductDetailPage,
  })),
);
const ProductionPage = lazy(() =>
  import("./features/production/ProductionPage").then((m) => ({
    default: m.ProductionPage,
  })),
);
const StockPage = lazy(() =>
  import("./features/stock/StockPage").then((m) => ({
    default: m.StockPage,
  })),
);
const DashboardPage = lazy(() =>
  import("./features/dashboard").then((m) => ({ default: m.DashboardPage })),
);
const ReportsPage = lazy(() =>
  import("./features/reports").then((m) => ({ default: m.ReportsPage })),
);
const AdminImportPage = lazy(() =>
  import("./features/admin-import").then((m) => ({
    default: m.AdminImportPage,
  })),
);

function RoleDefaultRedirect() {
  const { profile } = useAuth();
  return (
    <Navigate
      to={profile ? getDefaultRouteForRole(profile.role) : "/login"}
      replace
    />
  );
}

const IMPLEMENTED_PATHS = new Set([
  "/",
  "/customers",
  "/orders",
  "/deliveries",
  "/payments",
  "/pos",
  "/cash",
  "/production",
  "/products",
  "/stock",
  "/reports",
  "/employees",
  "/admin-import",
  "/activity-log",
]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<LoadingState label="Loading page..." />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<RequireAuth />}>
                  <Route element={<AppLayout />}>
                    {/* Dashboard & Reports (Owner & Accountant only) */}
                    <Route
                      element={
                        <RequireRole allowedRoles={["owner", "accountant"]} />
                      }
                    >
                      <Route path="/" element={<DashboardPage />} />
                      <Route path="/reports" element={<ReportsPage />} />
                    </Route>

                    {/* Customers */}
                  <Route
                    element={
                      <RequireRole
                        allowedRoles={["owner", "accountant", "sales"]}
                      />
                    }
                  >
                    <Route path="/customers" element={<CustomersPage />} />
                    <Route
                      path="/customers/:id"
                      element={<CustomerDetailPage />}
                    />
                  </Route>
                  <Route element={<RequireRole allowedRoles={["owner"]} />}>
                    <Route
                      path="/customers/:id/prices"
                      element={<CustomerPricesPage />}
                    />
                  </Route>

                  {/* Orders (Owner & Sales R/W; Accountant read-only) */}
                  <Route
                    element={
                      <RequireRole
                        allowedRoles={["owner", "accountant", "sales"]}
                      />
                    }
                  >
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route
                      path="/orders/summary"
                      element={<DailyOrderSummaryPage />}
                    />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                  </Route>

                  {/* Deliveries (Owner & Accountant see all; Sales sees/confirms own) */}
                  <Route
                    element={
                      <RequireRole
                        allowedRoles={["owner", "accountant", "sales"]}
                      />
                    }
                  >
                    <Route path="/deliveries" element={<DeliveryPage />} />
                    <Route path="/payments" element={<PaymentsPage />} />
                  </Route>

                  {/* POS Billing & Cash Closing / Expenses (Owner & Accountant only; Sales blocked) */}
                  <Route
                    element={
                      <RequireRole allowedRoles={["owner", "accountant"]} />
                    }
                  >
                    <Route path="/pos" element={<PosPage />} />
                    <Route path="/cash" element={<CashPage />} />
                  </Route>

                  {/* Production (Owner & Accountant only; Sales blocked) */}
                  <Route
                    element={
                      <RequireRole allowedRoles={["owner", "accountant"]} />
                    }
                  >
                    <Route path="/production" element={<ProductionPage />} />
                  </Route>

                  {/* Products (Sales sees read-only list/price, no recipes) */}
                  <Route
                    element={
                      <RequireRole
                        allowedRoles={["owner", "accountant", "sales"]}
                      />
                    }
                  >
                    <Route path="/products" element={<ProductsPage />} />
                    <Route
                      path="/products/:id"
                      element={<ProductDetailPage />}
                    />
                  </Route>

                  {/* Stock Inputs (Owner & Accountant only) */}
                  <Route
                    element={
                      <RequireRole allowedRoles={["owner", "accountant"]} />
                    }
                  >
                    <Route path="/stock" element={<StockPage />} />
                  </Route>

                  {/* Employees, Admin Import & Activity Log (Owner only) */}
                  <Route element={<RequireRole allowedRoles={["owner"]} />}>
                    <Route path="/employees" element={<EmployeesPage />} />
                    <Route path="/admin-import" element={<AdminImportPage />} />
                    <Route
                      path="/activity-log"
                      element={<ActivityLogPage />}
                    />
                  </Route>

                  {/* Remaining milestone placeholders */}
                  {NAV_ITEMS.filter(
                    (item) => !IMPLEMENTED_PATHS.has(item.to),
                  ).map((item) => (
                    <Route
                      key={item.to}
                      element={<RequireRole allowedRoles={item.roles} />}
                    >
                      <Route
                        path={item.to}
                        element={
                          <HomePage
                            sectionTitle={
                              item.to === "/" ? undefined : item.label
                            }
                          />
                        }
                      />
                    </Route>
                  ))}
                  <Route path="*" element={<RoleDefaultRedirect />} />
                </Route>
              </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
