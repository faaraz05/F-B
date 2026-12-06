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
import { ActivityLogPage, EmployeesPage } from "./features/employees";
import { ProductDetailPage } from "./features/products/ProductDetailPage";
import { ProductsPage } from "./features/products/ProductsPage";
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
