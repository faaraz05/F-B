import { describe, expect, it } from "vitest";
import { getDefaultRouteForRole, getNavItemsForRole } from "./navConfig";

describe("navConfig role visibility", () => {
  it("shows only Sales sections (and read-only Products) for sales role", () => {
    const labels = getNavItemsForRole("sales").map((item) => item.label);
    expect(labels).toEqual([
      "Customers",
      "Orders",
      "Deliveries",
      "Record Payment",
      "Products",
    ]);
    expect(getDefaultRouteForRole("sales")).toBe("/customers");
  });

  it("hides employees and activity log from accountant", () => {
    const labels = getNavItemsForRole("accountant").map((item) => item.label);
    expect(labels).not.toContain("Employees");
    expect(labels).not.toContain("Activity Log");
    expect(labels).toContain("Dashboard");
    expect(labels).toContain("POS Billing");
    expect(labels).toContain("Products");
  });

  it("shows all sections for owner", () => {
    const labels = getNavItemsForRole("owner").map((item) => item.label);
    expect(labels).toContain("Products");
    expect(labels).toContain("Employees");
    expect(labels).toContain("Activity Log");
    expect(getDefaultRouteForRole("owner")).toBe("/");
  });
});
