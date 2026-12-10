import {
  Activity,
  BarChart3,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  Package,
  ShoppingBag,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "./auth";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  roles: UserRole[];
}

// Role visibility strictly follows docs/ARCHITECTURE.md §4.3
export const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    to: "/",
    icon: LayoutDashboard,
    roles: ["owner", "accountant"],
  },
  {
    label: "Customers",
    to: "/customers",
    icon: Users,
    roles: ["owner", "accountant", "sales"],
  },
  {
    label: "Orders",
    to: "/orders",
    icon: ClipboardList,
    roles: ["owner", "accountant", "sales"],
  },
  {
    label: "Deliveries",
    to: "/deliveries",
    icon: Truck,
    roles: ["owner", "accountant", "sales"],
  },
  {
    label: "Record Payment",
    to: "/payments",
    icon: IndianRupee,
    roles: ["owner", "accountant", "sales"],
  },
  {
    label: "POS Billing",
    to: "/pos",
    icon: ShoppingBag,
    roles: ["owner", "accountant"],
  },
  {
    label: "Cash & Expenses",
    to: "/cash",
    icon: Wallet,
    roles: ["owner", "accountant"],
  },
  {
    label: "Production",
    to: "/production",
    icon: Factory,
    roles: ["owner", "accountant"],
  },
  {
    label: "Raw Materials & Stock",
    to: "/stock",
    icon: Warehouse,
    roles: ["owner", "accountant"],
  },
  {
    label: "Products",
    to: "/products",
    icon: Package,
    roles: ["owner", "accountant", "sales"],
  },
  {
    label: "Reports",
    to: "/reports",
    icon: BarChart3,
    roles: ["owner", "accountant"],
  },
  {
    label: "Employees",
    to: "/employees",
    icon: UserCheck,
    roles: ["owner"],
  },
  {
    label: "Excel Import",
    to: "/admin-import",
    icon: FileSpreadsheet,
    roles: ["owner"],
  },
  {
    label: "Activity Log",
    to: "/activity-log",
    icon: Activity,
    roles: ["owner"],
  },
];

export function getNavItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function getDefaultRouteForRole(role: UserRole): string {
  return role === "sales" ? "/customers" : "/";
}
