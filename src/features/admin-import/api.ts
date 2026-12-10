import type { Json } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type { ExistingRouteRef, ParsedImportWorkbook } from "./parser";
import {
  IMPORT_DATA_SHEETS,
  type ImportDataSheetName,
  type ImportMode,
} from "./schemas";

type ImportRpcName =
  | "import_customers"
  | "import_products"
  | "import_suppliers"
  | "import_employees"
  | "import_raw_materials";

const SHEET_TO_RPC: Record<ImportDataSheetName, ImportRpcName> = {
  Customers: "import_customers",
  Products: "import_products",
  Suppliers: "import_suppliers",
  Employees: "import_employees",
  RawMaterials: "import_raw_materials",
};

export interface ImportSheetRpcResult {
  batch_id: number;
  sheet_name: string;
  display_sheet: ImportDataSheetName;
  mode: ImportMode;
  inserted: number;
  updated: number;
  skipped: number;
  client_request_id: string;
}

export class ImportRunError extends Error {
  readonly failedSheet: ImportDataSheetName;
  readonly completedResults: ImportSheetRpcResult[];

  constructor(
    message: string,
    failedSheet: ImportDataSheetName,
    completedResults: ImportSheetRpcResult[],
  ) {
    super(message);
    this.name = "ImportRunError";
    this.failedSheet = failedSheet;
    this.completedResults = completedResults;
  }
}

function toDbError(err: { code?: string; message?: string }): Error {
  const msg = (err.message ?? "").toLowerCase();
  if (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  ) {
    return new Error("Only the business owner can run master data imports.");
  }
  return new Error(err.message || "Import request failed. Please try again.");
}

export function createUuid(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createSheetRequestIds(): Record<ImportDataSheetName, string> {
  return {
    Customers: createUuid(),
    Products: createUuid(),
    Suppliers: createUuid(),
    Employees: createUuid(),
    RawMaterials: createUuid(),
  };
}

export async function listExistingRoutes(): Promise<ExistingRouteRef[]> {
  const { data, error } = await supabase
    .from("routes")
    .select("id, name, active")
    .order("name", { ascending: true });

  if (error) {
    throw toDbError(error);
  }

  return data ?? [];
}

function parseRpcSummary(
  data: Json,
  displaySheet: ImportDataSheetName,
  mode: ImportMode,
  clientRequestId: string,
): ImportSheetRpcResult {
  const obj =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};

  return {
    batch_id: Number(obj.batch_id ?? 0),
    sheet_name: String(obj.sheet_name ?? displaySheet.toLowerCase()),
    display_sheet: displaySheet,
    mode: obj.mode === "update" ? "update" : mode,
    inserted: Number(obj.inserted ?? 0),
    updated: Number(obj.updated ?? 0),
    skipped: Number(obj.skipped ?? 0),
    client_request_id: clientRequestId,
  };
}

export async function importSingleSheet(input: {
  sheet: ImportDataSheetName;
  rows: Record<string, unknown>[];
  mode: ImportMode;
  clientRequestId: string;
}): Promise<ImportSheetRpcResult> {
  const rpcName = SHEET_TO_RPC[input.sheet];
  const { data, error } = await supabase.rpc(rpcName, {
    p_rows: input.rows as unknown as Json,
    p_mode: input.mode,
    p_client_request_id: input.clientRequestId,
  });

  if (error) {
    throw toDbError(error);
  }

  return parseRpcSummary(
    data,
    input.sheet,
    input.mode,
    input.clientRequestId,
  );
}

export async function runWorkbookImport(input: {
  parsed: ParsedImportWorkbook;
  mode: ImportMode;
  requestIds: Record<ImportDataSheetName, string>;
}): Promise<ImportSheetRpcResult[]> {
  if (!input.parsed.canImport) {
    throw new Error("Fix all blocking validation errors before importing.");
  }

  const results: ImportSheetRpcResult[] = [];

  for (const sheetName of IMPORT_DATA_SHEETS) {
    const sheetResult = input.parsed.sheets[sheetName];
    if (sheetResult.validPayloads.length === 0) {
      continue;
    }

    try {
      const summary = await importSingleSheet({
        sheet: sheetName,
        rows: sheetResult.validPayloads as Record<string, unknown>[],
        mode: input.mode,
        clientRequestId: input.requestIds[sheetName],
      });
      results.push(summary);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Failed while importing ${sheetName}`;
      throw new ImportRunError(
        `${sheetName}: ${message}`,
        sheetName,
        results,
      );
    }
  }

  return results;
}
