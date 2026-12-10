import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Upload,
  XCircle,
} from "lucide-react";
import { useMemo, useState, type ChangeEvent } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { useToast } from "../../components/Toast";
import { cn } from "../../lib/cn";
import {
  ImportRunError,
  createSheetRequestIds,
  type ImportSheetRpcResult,
} from "./api";
import { useExistingRoutes, useRunWorkbookImport } from "./hooks";
import {
  downloadErrorReport,
  parseImportWorkbookFile,
  type ParsedImportWorkbook,
  type ParsedPreviewRow,
} from "./parser";
import {
  IMPORT_DATA_SHEETS,
  SHEET_CANONICAL_HEADERS,
  type ImportDataSheetName,
  type ImportIssue,
  type ImportMode,
} from "./schemas";
import { downloadImportTemplate } from "./template";

const SHEET_LABELS: Record<ImportDataSheetName, string> = {
  Customers: "Customers",
  Products: "Products",
  Suppliers: "Suppliers",
  Employees: "Employees",
  RawMaterials: "Raw Materials",
};

function formatPreviewCell(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return String(value);
}

export function AdminImportPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const isOwner = profile?.role === "owner";

  const routesQuery = useExistingRoutes(isOwner);
  const importMutation = useRunWorkbookImport();

  const [mode, setMode] = useState<ImportMode>("skip");
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [isParsing, setIsParsing] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedWorkbook, setParsedWorkbook] =
    useState<ParsedImportWorkbook | null>(null);
  const [activeSheet, setActiveSheet] =
    useState<ImportDataSheetName>("Customers");
  const [issueFilter, setIssueFilter] = useState<"all" | "error" | "warning">(
    "all",
  );
  const [requestIds, setRequestIds] = useState<
    Record<ImportDataSheetName, string>
  >(() => createSheetRequestIds());
  const [importResults, setImportResults] = useState<ImportSheetRpcResult[]>(
    [],
  );
  const [partialFailureMessage, setPartialFailureMessage] = useState<
    string | null
  >(null);

  const filteredIssues = useMemo<ImportIssue[]>(() => {
    if (!parsedWorkbook) return [];
    if (issueFilter === "error") return parsedWorkbook.errors;
    if (issueFilter === "warning") return parsedWorkbook.warnings;
    return parsedWorkbook.issues;
  }, [parsedWorkbook, issueFilter]);

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-700" />
        <h2 className="mt-3 text-base font-semibold text-stone-900">
          Owner Access Required
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Only the business owner can run the one-time Excel master data import.
        </p>
      </div>
    );
  }

  if (routesQuery.isLoading) {
    return <LoadingState label="Loading routes for import validation..." />;
  }

  if (routesQuery.isError) {
    return (
      <ErrorState
        title="Could not load routes"
        message={
          routesQuery.error instanceof Error
            ? routesQuery.error.message
            : "Unable to load existing routes for validation."
        }
        onRetry={() => void routesQuery.refetch()}
      />
    );
  }

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      await downloadImportTemplate();
    } catch (err) {
      toast({
        title: "Template download failed",
        description:
          err instanceof Error ? err.message : "Could not generate template.",
        variant: "error",
      });
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    if (!parsedWorkbook || parsedWorkbook.issues.length === 0) return;
    setIsDownloadingReport(true);
    try {
      await downloadErrorReport(parsedWorkbook.issues);
    } catch (err) {
      toast({
        title: "Error report download failed",
        description:
          err instanceof Error
            ? err.message
            : "Could not generate error report.",
        variant: "error",
      });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setParseError(null);
    setImportResults([]);
    setPartialFailureMessage(null);
    setRequestIds(createSheetRequestIds());
    setIsParsing(true);

    try {
      const parsed = await parseImportWorkbookFile(file, {
        existingRoutes: routesQuery.data ?? [],
      });
      setParsedWorkbook(parsed);

      const firstPopulated = IMPORT_DATA_SHEETS.find(
        (name) => parsed.sheets[name].rows.length > 0,
      );
      if (firstPopulated) {
        setActiveSheet(firstPopulated);
      }
      setIssueFilter(parsed.errors.length > 0 ? "all" : "warning");
    } catch (err) {
      setParsedWorkbook(null);
      setParseError(
        err instanceof Error
          ? err.message
          : "Unable to read the uploaded Excel workbook.",
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleModeChange = (nextMode: ImportMode) => {
    setMode(nextMode);
    setRequestIds(createSheetRequestIds());
    setImportResults([]);
    setPartialFailureMessage(null);
  };

  const handleConfirmImport = async () => {
    if (!parsedWorkbook || !parsedWorkbook.canImport) return;
    setPartialFailureMessage(null);

    try {
      const results = await importMutation.mutateAsync({
        parsed: parsedWorkbook,
        mode,
        requestIds,
      });
      setImportResults(results);
    } catch (err) {
      if (err instanceof ImportRunError) {
        setImportResults(err.completedResults);
        setPartialFailureMessage(err.message);
      } else {
        setPartialFailureMessage(
          err instanceof Error ? err.message : "Import failed.",
        );
      }
    }
  };

  const currentSheet = parsedWorkbook?.sheets[activeSheet];
  const currentHeaders = SHEET_CANONICAL_HEADERS[activeSheet];
  const canConfirm = Boolean(
    parsedWorkbook &&
      parsedWorkbook.canImport &&
      !isParsing &&
      !importMutation.isPending,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            One-Time Excel Import
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Import customers, products, suppliers, employee records (without
            logins), and raw materials from the agreed Excel template.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDownloadTemplate()}
          disabled={isDownloadingTemplate}
          className="inline-flex items-center justify-center gap-2 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 shadow-xs hover:bg-stone-50 disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-amber-700" />
          {isDownloadingTemplate ? "Generating..." : "Download Template"}
        </button>
      </div>

      <section className="rounded-lg border border-stone-200 bg-white p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="import-workbook-input"
              className="block text-sm font-medium text-stone-800"
            >
              Upload Excel Workbook (.xlsx / .xls)
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label
                htmlFor="import-workbook-input"
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-stone-50 px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100"
              >
                <Upload className="h-4 w-4 text-stone-600" />
                Choose File
              </label>
              <input
                id="import-workbook-input"
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
              <span className="text-sm text-stone-600">
                {selectedFileName || "No file chosen"}
              </span>
            </div>
            <p className="mt-2 text-xs text-stone-500">
              All validation runs in your browser before any database change.
              Existing routes loaded: {routesQuery.data?.length ?? 0}.
            </p>
          </div>

          <div>
            <label
              htmlFor="import-mode-select"
              className="block text-sm font-medium text-stone-800"
            >
              Existing-Record Mode (Re-run Behaviour)
            </label>
            <select
              id="import-mode-select"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as ImportMode)}
              disabled={importMutation.isPending}
              className="mt-2 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value="skip">
                Skip existing records (match by natural key)
              </option>
              <option value="update">
                Update existing records (overwrite matching fields)
              </option>
            </select>
            <p className="mt-2 text-xs text-stone-500">
              Natural keys: Customers (name + contact), Products/Suppliers/Raw
              Materials (name), Employees (name + phone).
            </p>
          </div>
        </div>
      </section>

      {isParsing ? (
        <LoadingState label="Parsing and validating Excel workbook..." />
      ) : null}

      {parseError ? (
        <ErrorState title="Could not parse workbook" message={parseError} />
      ) : null}

      {parsedWorkbook ? (
        <>
          <section className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-500 uppercase">
                <FileSpreadsheet className="h-4 w-4 text-stone-400" />
                Total Rows
              </div>
              <p className="mt-1 text-2xl font-semibold text-stone-900">
                {parsedWorkbook.totalRows}
              </p>
            </div>

            <div
              className={cn(
                "rounded-lg border p-4",
                parsedWorkbook.errors.length > 0
                  ? "border-red-200 bg-red-50"
                  : "border-stone-200 bg-white",
              )}
            >
              <div className="flex items-center gap-2 text-xs font-medium text-stone-600 uppercase">
                <XCircle
                  className={cn(
                    "h-4 w-4",
                    parsedWorkbook.errors.length > 0
                      ? "text-red-600"
                      : "text-stone-400",
                  )}
                />
                Blocking Errors
              </div>
              <p
                className={cn(
                  "mt-1 text-2xl font-semibold",
                  parsedWorkbook.errors.length > 0
                    ? "text-red-700"
                    : "text-stone-900",
                )}
              >
                {parsedWorkbook.errors.length}
              </p>
            </div>

            <div
              className={cn(
                "rounded-lg border p-4",
                parsedWorkbook.warnings.length > 0
                  ? "border-amber-200 bg-amber-50"
                  : "border-stone-200 bg-white",
              )}
            >
              <div className="flex items-center gap-2 text-xs font-medium text-stone-600 uppercase">
                <AlertTriangle
                  className={cn(
                    "h-4 w-4",
                    parsedWorkbook.warnings.length > 0
                      ? "text-amber-600"
                      : "text-stone-400",
                  )}
                />
                Warnings
              </div>
              <p
                className={cn(
                  "mt-1 text-2xl font-semibold",
                  parsedWorkbook.warnings.length > 0
                    ? "text-amber-800"
                    : "text-stone-900",
                )}
              >
                {parsedWorkbook.warnings.length}
              </p>
            </div>

            <div
              className={cn(
                "rounded-lg border p-4",
                parsedWorkbook.canImport
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-red-200 bg-red-50",
              )}
            >
              <div className="flex items-center gap-2 text-xs font-medium text-stone-600 uppercase">
                <CheckCircle2
                  className={cn(
                    "h-4 w-4",
                    parsedWorkbook.canImport
                      ? "text-emerald-700"
                      : "text-red-600",
                  )}
                />
                Validation Status
              </div>
              <p
                className={cn(
                  "mt-1 text-sm font-semibold",
                  parsedWorkbook.canImport
                    ? "text-emerald-800"
                    : "text-red-800",
                )}
              >
                {parsedWorkbook.canImport
                  ? "Ready to import"
                  : "Fix errors before importing"}
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4">
            <div className="text-sm text-stone-700">
              {parsedWorkbook.errors.length > 0 ? (
                <span className="font-medium text-red-700">
                  Import is blocked until all {parsedWorkbook.errors.length}{" "}
                  blocking error
                  {parsedWorkbook.errors.length === 1 ? "" : "s"} are fixed.
                </span>
              ) : (
                <span className="font-medium text-emerald-800">
                  All {parsedWorkbook.totalRows} row
                  {parsedWorkbook.totalRows === 1 ? "" : "s"} passed validation.
                  Each sheet runs as a single transaction.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {parsedWorkbook.issues.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleDownloadErrorReport()}
                  disabled={isDownloadingReport}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {isDownloadingReport
                    ? "Exporting..."
                    : "Download Error Report"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                disabled={!canConfirm}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {importMutation.isPending ? "Importing..." : "Confirm Import"}
              </button>
            </div>
          </div>

          {partialFailureMessage ? (
            <ErrorState
              title="Import stopped with an error"
              message={partialFailureMessage}
            />
          ) : null}

          {importResults.length > 0 ? (
            <section className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
              <h2 className="text-sm font-semibold text-emerald-950">
                Import Summary
              </h2>
              <div className="mt-3 overflow-x-auto rounded-md border border-emerald-200 bg-white">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Sheet</th>
                      <th className="px-4 py-2.5">Mode</th>
                      <th className="px-4 py-2.5">Batch ID</th>
                      <th className="px-4 py-2.5 text-right">Inserted</th>
                      <th className="px-4 py-2.5 text-right">Updated</th>
                      <th className="px-4 py-2.5 text-right">Skipped</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {importResults.map((res) => (
                      <tr key={res.display_sheet}>
                        <td className="px-4 py-2.5 font-medium text-stone-900">
                          {SHEET_LABELS[res.display_sheet]}
                        </td>
                        <td className="px-4 py-2.5 text-stone-700 uppercase">
                          {res.mode}
                        </td>
                        <td className="px-4 py-2.5 text-stone-600">
                          #{res.batch_id}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-emerald-700">
                          {res.inserted}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-amber-700">
                          {res.updated}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {res.skipped}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {parsedWorkbook.issues.length > 0 ? (
            <section className="rounded-lg border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900">
                  Validation Issues ({filteredIssues.length})
                </h2>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ["all", `All (${parsedWorkbook.issues.length})`],
                      ["error", `Errors (${parsedWorkbook.errors.length})`],
                      [
                        "warning",
                        `Warnings (${parsedWorkbook.warnings.length})`,
                      ],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setIssueFilter(key)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium",
                        issueFilter === key
                          ? "bg-stone-900 text-white"
                          : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 max-h-72 overflow-auto rounded-md border border-stone-200">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="sticky top-0 bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                    <tr>
                      <th className="px-3 py-2">Severity</th>
                      <th className="px-3 py-2">Sheet</th>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Column</th>
                      <th className="px-3 py-2">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredIssues.map((issue, idx) => (
                      <tr
                        key={`${issue.sheet}-${issue.row}-${issue.column}-${idx}`}
                        className={
                          issue.severity === "error"
                            ? "bg-red-50/60"
                            : "bg-amber-50/40"
                        }
                      >
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                              issue.severity === "error"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-800",
                            )}
                          >
                            {issue.severity}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium text-stone-900">
                          {issue.sheet}
                        </td>
                        <td className="px-3 py-2 text-stone-700">
                          {issue.row > 0 ? issue.row : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-stone-700">
                          {issue.column || "—"}
                        </td>
                        <td className="px-3 py-2 text-stone-800">
                          {issue.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="rounded-lg border border-stone-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
              {IMPORT_DATA_SHEETS.map((sheetName) => {
                const sheetData = parsedWorkbook.sheets[sheetName];
                const sheetErrors = sheetData.rows.reduce(
                  (sum, row) => sum + row.errors.length,
                  0,
                );
                const sheetWarnings = sheetData.rows.reduce(
                  (sum, row) => sum + row.warnings.length,
                  0,
                );
                const active = activeSheet === sheetName;

                return (
                  <button
                    key={sheetName}
                    type="button"
                    onClick={() => setActiveSheet(sheetName)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-amber-700 text-white"
                        : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100",
                    )}
                  >
                    <span>{SHEET_LABELS[sheetName]}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[11px]",
                        active
                          ? "bg-amber-800 text-amber-100"
                          : "bg-stone-200 text-stone-700",
                      )}
                    >
                      {sheetData.rows.length}
                    </span>
                    {sheetErrors > 0 ? (
                      <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] text-white">
                        {sheetErrors} err
                      </span>
                    ) : sheetWarnings > 0 ? (
                      <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] text-white">
                        {sheetWarnings} warn
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 overflow-x-auto rounded-md border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Status</th>
                    {currentHeaders.map((col) => (
                      <th key={col} className="px-3 py-2 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!currentSheet || currentSheet.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={currentHeaders.length + 2}
                        className="px-4 py-6 text-center text-sm text-stone-500"
                      >
                        No rows found in {SHEET_LABELS[activeSheet]}.
                      </td>
                    </tr>
                  ) : (
                    currentSheet.rows.map(
                      (row: ParsedPreviewRow<Record<string, unknown>>) => {
                        const hasErrors = row.errors.length > 0;
                        const hasWarnings = row.warnings.length > 0;
                        const sourceObj = row.parsed ?? row.raw;

                        return (
                          <tr
                            key={row.rowNumber}
                            className={cn(
                              hasErrors
                                ? "bg-red-50/70"
                                : hasWarnings
                                  ? "bg-amber-50/40"
                                  : "bg-white",
                            )}
                          >
                            <td className="px-3 py-2 font-mono text-xs text-stone-600">
                              {row.rowNumber}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {hasErrors ? (
                                <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                                  Error ({row.errors.length})
                                </span>
                              ) : hasWarnings ? (
                                <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                                  Warning ({row.warnings.length})
                                </span>
                              ) : (
                                <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                                  Valid
                                </span>
                              )}
                            </td>
                            {currentHeaders.map((col) => (
                              <td
                                key={col}
                                className="px-3 py-2 whitespace-nowrap text-stone-800"
                              >
                                {formatPreviewCell(sourceObj[col])}
                              </td>
                            ))}
                          </tr>
                        );
                      },
                    )
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
