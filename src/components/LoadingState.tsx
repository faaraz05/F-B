import { Loader2 } from "lucide-react";
import { cn } from "../lib/cn";

interface LoadingStateProps {
  label?: string;
  fullScreen?: boolean;
  className?: string;
}

export function LoadingState({
  label = "Loading...",
  fullScreen = false,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-2 text-stone-600",
        fullScreen ? "min-h-screen" : "py-12",
        className,
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-amber-700" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
