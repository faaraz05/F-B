import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type { ParsedImportWorkbook } from "./parser";
import type { ImportDataSheetName, ImportMode } from "./schemas";

export const adminImportKeys = {
  routes: ["admin-import", "routes"] as const,
};

export function useExistingRoutes(enabled = true) {
  return useQuery({
    queryKey: adminImportKeys.routes,
    queryFn: api.listExistingRoutes,
    enabled,
  });
}

export function useRunWorkbookImport() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (input: {
      parsed: ParsedImportWorkbook;
      mode: ImportMode;
      requestIds: Record<ImportDataSheetName, string>;
    }) => api.runWorkbookImport(input),
    onSuccess: (results) => {
      const totalInserted = results.reduce((sum, r) => sum + r.inserted, 0);
      const totalUpdated = results.reduce((sum, r) => sum + r.updated, 0);
      const totalSkipped = results.reduce((sum, r) => sum + r.skipped, 0);

      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      void queryClient.invalidateQueries({ queryKey: ["raw_materials"] });
      void queryClient.invalidateQueries({ queryKey: ["raw-materials"] });
      void queryClient.invalidateQueries({ queryKey: ["stock"] });
      void queryClient.invalidateQueries({ queryKey: ["activity_log"] });

      toast({
        title: "Excel import complete",
        description: `${totalInserted} inserted, ${totalUpdated} updated, ${totalSkipped} skipped.`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Import failed",
        description: err.message,
        variant: "error",
      });
    },
  });
}
