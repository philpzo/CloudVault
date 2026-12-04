import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { HealthConnectionState } from "@/types/api";
import { cn } from "@/utils/cn";

interface BackendHealthBadgeProps {
  state: HealthConnectionState;
  onRefresh?: () => void;
  compact?: boolean;
}

const statusCopy: Record<
  HealthConnectionState,
  { label: string; dotClass: string; variant: "success" | "warning" | "neutral" }
> = {
  online: {
    label: "API Healthy",
    dotClass: "bg-emerald-500",
    variant: "success",
  },
  checking: {
    label: "Checking API",
    dotClass: "bg-electric-500 animate-pulse",
    variant: "neutral",
  },
  offline: {
    label: "API Offline",
    dotClass: "bg-amber-500",
    variant: "warning",
  },
};

export function BackendHealthBadge({
  state,
  onRefresh,
  compact = false,
}: BackendHealthBadgeProps) {
  const current = statusCopy[state];

  return (
    <div className="inline-flex items-center gap-1.5">
      <Badge variant={current.variant} className="gap-1.5 font-medium">
        <span className={cn("h-1.5 w-1.5 rounded-full", current.dotClass)} />
        <span>{compact ? current.label.replace("API ", "") : current.label}</span>
      </Badge>
      {onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh backend health status"
          title="Check GET /api/v1/health"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-vault-border bg-white text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-navy-900"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", state === "checking" && "animate-spin")} />
        </button>
      ) : null}
    </div>
  );
}
