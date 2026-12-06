// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "../../app/auth";
import { todayIST } from "../../lib/format";
import { ProductionPage } from "./ProductionPage";
import * as api from "./api";

const mockUseAuth = vi.fn();
const mockToast = vi.fn();

vi.mock("../../app/auth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../../components/Toast", () => ({
  useToast: () => ({ toast: mockToast, dismiss: vi.fn() }),
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {},
}));

vi.mock("./api", () => ({
  createIdempotencyKey: () => "11111111-1111-4111-8111-111111111111",
  listProducts: vi.fn(),
  listActiveRecipes: vi.fn(),
  listDailyOrderSummary: vi.fn(),
  getProductionPlanByDate: vi.fn(),
  listUnclosedPreviousPlans: vi.fn(),
  listProductionPlanItems: vi.fn(),
  listProductionBatches: vi.fn(),
  listBatchMaterials: vi.fn(),
  listFinishedGoodsStock: vi.fn(),
  listRawMaterialStock: vi.fn(),
  listRecycledStock: vi.fn(),
  listWastageReport: vi.fn(),
  createProductionPlan: vi.fn(),
  updateProductionPlanItem: vi.fn(),
  recordBatch: vi.fn(),
  recycleStock: vi.fn(),
}));

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TODAY = todayIST();

const PRODUCTS: api.ProductRow[] = [
  {
    id: 1,
    name: "Chapathi",
    price: 6,
    shelf_life_days: 2,
    recyclable: true,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: 2,
    name: "Appam",
    price: 8,
    shelf_life_days: 1,
    recyclable: false,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const RECIPES: api.RecipeWithItems[] = [
  {
    id: 11,
    product_id: 1,
    notes: "Standard chapathi dough",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    recipe_items: [
      {
        id: 101,
        recipe_id: 11,
        material_id: 10,
        qty_per_100_pieces: 5, // 5 kg per 100 pcs
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        raw_materials: { id: 10, name: "Wheat Flour", unit: "kg" },
      },
      {
        id: 102,
        recipe_id: 11,
        material_id: 11,
        qty_per_100_pieces: 0.5, // 0.5 L per 100 pcs
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        raw_materials: { id: 11, name: "Cooking Oil", unit: "L" },
      },
    ],
  },
];

const RAW_MATERIAL_STOCK: api.RawMaterialStockRow[] = [
  {
    material_id: 10,
    name: "Wheat Flour",
    unit: "kg",
    reorder_level: 20,
    active: true,
    stock_qty: 50,
  },
  {
    material_id: 11,
    name: "Cooking Oil",
    unit: "L",
    reorder_level: 5,
    active: true,
    stock_qty: 1, // Low stock to test negative stock confirmation
  },
];

const FINISHED_GOODS_STOCK: api.FinishedGoodsStockRow[] = [
  {
    product_id: 1,
    name: "Chapathi",
    recyclable: true,
    shelf_life_days: 2,
    active: true,
    stock_qty: 85,
  },
  {
    product_id: 2,
    name: "Appam",
    recyclable: false,
    shelf_life_days: 1,
    active: true,
    stock_qty: 40,
  },
];

const RECYCLED_STOCK: api.RecycledStockRow[] = [
  {
    product_id: 1,
    name: "Chapathi",
    recyclable: true,
    active: true,
    stock_qty: 15,
  },
  {
    product_id: 2,
    name: "Appam",
    recyclable: false,
    active: true,
    stock_qty: 0,
  },
];

function setupAuth(role: UserRole = "accountant") {
  mockUseAuth.mockReturnValue({
    profile: {
      userId: "user-1",
      employeeId: 1,
      employeeName: "Production Lead",
      role,
      active: true,
    },
  });
}

function setupDefaultMocks() {
  vi.mocked(api.listProducts).mockResolvedValue(PRODUCTS);
  vi.mocked(api.listActiveRecipes).mockResolvedValue(RECIPES);
  vi.mocked(api.listDailyOrderSummary).mockResolvedValue([
    {
      delivery_date: TODAY,
      product_id: 1,
      product_name: "Chapathi",
      route_id: 1,
      route_name: "North Route",
      total_qty: 300,
    },
  ]);
  vi.mocked(api.getProductionPlanByDate).mockResolvedValue(null);
  vi.mocked(api.listUnclosedPreviousPlans).mockResolvedValue([
    {
      id: 9,
      plan_date: "2026-12-05",
      notes: null,
      day_closed_at: null,
      created_by: "user-1",
      created_at: "2026-12-05T06:00:00Z",
      updated_at: "2026-12-05T06:00:00Z",
    },
  ]);
  vi.mocked(api.listProductionPlanItems).mockResolvedValue([]);
  vi.mocked(api.listProductionBatches).mockResolvedValue([
    {
      id: 50,
      batch_no: "B-20261206-0001",
      production_date: TODAY,
      expiry_date: "2026-12-08",
      product_id: 1,
      qty_produced: 200,
      wastage_qty: 4,
      wastage_reason: "Overcooked",
      recycled_used: 5,
      client_request_id: null,
      created_by: "user-1",
      created_at: "2026-12-06T07:00:00Z",
      updated_at: "2026-12-06T07:00:00Z",
      products: {
        id: 1,
        name: "Chapathi",
        recyclable: true,
        shelf_life_days: 2,
      },
      batch_materials: [],
    },
  ]);
  vi.mocked(api.listFinishedGoodsStock).mockResolvedValue(FINISHED_GOODS_STOCK);
  vi.mocked(api.listRawMaterialStock).mockResolvedValue(RAW_MATERIAL_STOCK);
  vi.mocked(api.listRecycledStock).mockResolvedValue(RECYCLED_STOCK);
  vi.mocked(api.listWastageReport).mockResolvedValue([]);
  vi.mocked(api.createProductionPlan).mockResolvedValue(10);
  vi.mocked(api.updateProductionPlanItem).mockResolvedValue(undefined);
  vi.mocked(api.recordBatch).mockResolvedValue({
    batch_id: 51,
    batch_no: "B-20261206-0002",
    expiry_date: "2026-12-08",
    remaining_materials: [
      { material_id: 10, name: "Wheat Flour", unit: "kg", stock_qty: 35 },
      { material_id: 11, name: "Cooking Oil", unit: "L", stock_qty: -0.5 },
    ],
  });
  vi.mocked(api.recycleStock).mockResolvedValue(77);
}

function renderProductionPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ProductionPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setupAuth("accountant");
  setupDefaultMocks();
});

afterEach(() => {
  cleanup();
});

describe("ProductionPage", () => {
  it("blocks Sales role from viewing production workspace", () => {
    setupAuth("sales");
    renderProductionPage();

    expect(screen.getByText("Access Restricted")).toBeTruthy();
    expect(api.listProducts).not.toHaveBeenCalled();
  });

  it("shows unclosed previous-day recyclable stock reminder and supports creating/editing daily production plan", async () => {
    renderProductionPage();

    await waitFor(() => {
      expect(screen.getByTestId("unclosed-day-reminder")).toBeTruthy();
    });
    expect(
      screen.getByText(/Previous day stock not closed \(05-12-2026\)/),
    ).toBeTruthy();
    expect(screen.getByText(/North Route: 300/)).toBeTruthy();

    vi.mocked(api.getProductionPlanByDate).mockResolvedValue({
      id: 10,
      plan_date: TODAY,
      notes: null,
      day_closed_at: null,
      created_by: "user-1",
      created_at: "2026-12-06T06:00:00Z",
      updated_at: "2026-12-06T06:00:00Z",
    });
    vi.mocked(api.listProductionPlanItems).mockResolvedValue([
      {
        id: 201,
        plan_id: 10,
        product_id: 1,
        ordered_qty: 300,
        planned_qty: 300,
        created_at: "2026-12-06T06:00:00Z",
        updated_at: "2026-12-06T06:00:00Z",
        products: {
          id: 1,
          name: "Chapathi",
          recyclable: true,
          shelf_life_days: 2,
          active: true,
        },
      },
    ]);

    fireEvent.click(
      screen.getByRole("button", { name: /Create Production Plan/i }),
    );

    await waitFor(() => {
      expect(api.createProductionPlan).toHaveBeenCalledWith(TODAY);
      expect(screen.getByLabelText("Planned qty for Chapathi")).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText("Planned qty for Chapathi"), {
      target: { value: "350" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(api.updateProductionPlanItem).toHaveBeenCalledWith(10, {
        plan_id: 10,
        product_id: 1,
        planned_qty: 350,
      });
    });
  });

  it("auto-scales recipe, marks overridden materials, requires negative stock confirmation with reason, and immediately displays remaining stock", async () => {
    renderProductionPage();

    await waitFor(() => {
      expect(
        screen.getAllByRole("button", { name: /Record Batch/i }).length,
      ).toBeGreaterThan(0);
    });

    // Click header Record Batch button
    fireEvent.click(screen.getAllByRole("button", { name: /Record Batch/i })[0]);

    const dialog = await screen.findByRole("dialog");

    // Default qty_produced = 100 -> Wheat Flour = 5 kg, Cooking Oil = 0.5 L
    const flourInput = within(dialog).getByLabelText(
      "Wheat Flour quantity used",
    ) as HTMLInputElement;
    const oilInput = within(dialog).getByLabelText(
      "Cooking Oil quantity used",
    ) as HTMLInputElement;
    expect(flourInput.value).toBe("5");
    expect(oilInput.value).toBe("0.5");

    // Change qty_produced to 300 -> auto-scales to 15 kg & 1.5 L (Cooking Oil stock is 1 L -> negative!)
    fireEvent.change(within(dialog).getByLabelText("Qty Produced (pieces) *"), {
      target: { value: "300" },
    });

    await waitFor(() => {
      expect(flourInput.value).toBe("15");
      expect(oilInput.value).toBe("1.5");
    });

    // Override Wheat Flour from 15 to 16 -> visible "Overridden" marker
    fireEvent.change(flourInput, { target: { value: "16" } });
    await waitFor(() => {
      expect(
        within(
          within(dialog).getByTestId("batch-material-row-10"),
        ).getByText("Overridden"),
      ).toBeTruthy();
    });

    // Negative stock alert appears because Cooking Oil (1.5 L) > stock (1 L)
    expect(
      within(dialog).getByText(/Negative raw material stock confirmation required/i),
    ).toBeTruthy();

    // Attempt save without confirming negative stock or entering reason -> blocked
    fireEvent.click(within(dialog).getByRole("button", { name: "Save Batch" }));
    await waitFor(() => {
      expect(
        within(dialog).getByText(
          /Confirm allowing negative raw material stock before saving/i,
        ),
      ).toBeTruthy();
      expect(
        within(dialog).getByText(
          /Reason is mandatory when raw material stock goes negative/i,
        ),
      ).toBeTruthy();
    });
    expect(api.recordBatch).not.toHaveBeenCalled();

    // Confirm negative stock and enter mandatory reason
    fireEvent.click(
      within(dialog).getByLabelText(
        /Confirm allowing negative raw material stock/i,
      ),
    );
    fireEvent.change(
      within(dialog).getByLabelText(/Mandatory Reason for Negative Stock/i),
      { target: { value: "Morning oil purchase pending entry" } },
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Save Batch" }));

    await waitFor(() => {
      expect(api.recordBatch).toHaveBeenCalledTimes(1);
    });

    const [submittedValues, clientRequestId] =
      vi.mocked(api.recordBatch).mock.calls[0];
    expect(clientRequestId).toMatch(UUID_REGEX);
    expect(submittedValues.qty_produced).toBe(300);
    expect(submittedValues.overrides).toEqual([
      { material_id: 10, qty_used: 16 },
    ]);
    expect(submittedValues.allow_negative).toBe(true);
    expect(submittedValues.negative_reason).toBe(
      "Morning oil purchase pending entry",
    );

    // Immediately displays raw material remaining (PRO-3) inside dialog and page banner
    await waitFor(() => {
      expect(within(dialog).getByTestId("batch-saved-summary")).toBeTruthy();
      expect(within(dialog).getByText(/B-20261206-0002/)).toBeTruthy();
      expect(within(dialog).getByText(/35 kg/)).toBeTruthy();
      expect(within(dialog).getByText(/-0.5 L/)).toBeTruthy();
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.getByTestId("last-batch-remaining-banner")).toBeTruthy();
    });
  });

  it("excludes non-recyclable products and enforces 20-30% loss_pct in Close Day Stock", async () => {
    renderProductionPage();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Close Day Stock" }),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Close Day Stock" }));

    const dialog = await screen.findByRole("dialog");
    const productSelect = within(dialog).getByLabelText(
      "Recyclable Product *",
    ) as HTMLSelectElement;

    // Only recyclable product (Chapathi) is present; Appam (non-recyclable) is excluded
    const optionTexts = Array.from(productSelect.options).map((o) => o.text);
    expect(optionTexts.some((t) => t.includes("Chapathi"))).toBe(true);
    expect(optionTexts.some((t) => t.includes("Appam"))).toBe(false);

    // Pre-filled with unsold stock on hand (85) and default 25% loss
    const qtyInput = within(dialog).getByLabelText(
      "Unsold Qty to Recycle (pcs) *",
    ) as HTMLInputElement;
    const lossInput = within(dialog).getByLabelText(
      "Loss Percentage (20%–30%) *",
    ) as HTMLInputElement;
    expect(qtyInput.value).toBe("85");
    expect(lossInput.value).toBe("25");

    // Invalid loss_pct (< 20) rejected
    fireEvent.change(lossInput, { target: { value: "15" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Confirm Close Day Stock/i }),
    );
    await waitFor(() => {
      expect(
        within(dialog).getByText(/Loss percentage must be between 20% and 30%/i),
      ).toBeTruthy();
    });
    expect(api.recycleStock).not.toHaveBeenCalled();

    // Invalid loss_pct (> 30) rejected
    fireEvent.change(lossInput, { target: { value: "35" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Confirm Close Day Stock/i }),
    );
    await waitFor(() => {
      expect(
        within(dialog).getByText(/Loss percentage must be between 20% and 30%/i),
      ).toBeTruthy();
    });
    expect(api.recycleStock).not.toHaveBeenCalled();

    // Valid loss_pct (22%) and adjusted qty (60) submits cleanly
    fireEvent.change(qtyInput, { target: { value: "60" } });
    fireEvent.change(lossInput, { target: { value: "22" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Confirm Close Day Stock/i }),
    );

    await waitFor(() => {
      expect(api.recycleStock).toHaveBeenCalledTimes(1);
    });

    const [recycleValues, reqId] = vi.mocked(api.recycleStock).mock.calls[0];
    expect(reqId).toMatch(UUID_REGEX);
    expect(recycleValues.product_id).toBe(1);
    expect(recycleValues.qty).toBe(60);
    expect(recycleValues.loss_pct).toBe(22);
  });
});
