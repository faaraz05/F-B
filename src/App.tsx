import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./app/AppLayout";
import { AuthProvider, useAuth } from "./app/auth";
import { RequireAuth, RequireRole } from "./app/guards";
import { HomePage } from "./app/HomePage";
import { LoginPage } from "./app/LoginPage";
import { getDefaultRouteForRole, NAV_ITEMS } from "./app/navConfig";
import { ToastProvider } from "./components/Toast";
import { CustomerDetailPage } from "./features/customers/CustomerDetailPage";
import { CustomerPricesPage } from "./features/customers/CustomerPricesPage";
import { CustomersPage } from "./features/customers/CustomersPage";
import { DeliveryPage } from "./features/delivery";
import { ActivityLogPage, EmployeesPage } from "./features/employees";
import {
  DailyOrderSummaryPage,
  OrderDetailPage,
  OrdersPage,
} from "./features/orders";
import { CashPage } from "./features/cash";
import { PaymentsPage } from "./features/payments";
import { PosPage } from "./features/pos";
import { ProductDetailPage } from "./features/products/ProductDetailPage";
import { ProductsPage } from "./features/products/ProductsPage";
import { ProductionPage } from "./features/production";
import { StockPage } from "./features/stock";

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
  "/customers",
  "/orders",
  "/deliveries",
  "/payments",
  "/pos",
  "/cash",
  "/production",
  "/products",
  "/stock",
  "/employees",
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
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppLayout />}>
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

                  {/* Employees & Activity Log (Owner only) */}
                  <Route element={<RequireRole allowedRoles={["owner"]} />}>
                    <Route path="/employees" element={<EmployeesPage />} />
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
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
