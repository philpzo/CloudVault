import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { HardDrive, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { fetchDashboardStorage } from "@/services/dashboardService";
import type { DashboardStorageResponse } from "@/types/api";
import { formatBytes } from "@/utils/format";

const CATEGORY_COLORS: Record<string, { label: string; color: string }> = {
  documents: { label: "Documents", color: "bg-philpzo-burgundy" },
  images: { label: "Images", color: "bg-electric-500" },
  archives: { label: "Archives", color: "bg-philpzo-gold" },
  code: { label: "Code & Text", color: "bg-emerald-500" },
};

export function StorageOverviewPage() {
  const { accessToken } = useAuth();
  const { user } = useOutletContext<AppShellContext>();
  const [storage, setStorage] = useState<DashboardStorageResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    fetchDashboardStorage(accessToken, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setStorage(res);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accessToken]);

  const used = storage?.used_bytes ?? user.storage_quota?.used_storage_bytes ?? 0;
  const max = storage?.max_bytes ?? user.storage_quota?.max_storage_bytes ?? 0;
  const avail = storage?.available_bytes ?? Math.max(0, max - used);
  const pct = storage?.usage_percent ?? (max > 0 ? Math.round((used / max) * 100) : 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-philpzo-burgundy dark:text-philpzo-gold" />
              Storage Overview
            </CardTitle>
            <CardDescription>
              Real-time storage usage across your active and trashed CloudVault files
            </CardDescription>
          </div>
          <Badge variant="accent">{pct}% used</Badge>
        </CardHeader>
        <CardContent className="space-y-5">
          {loading ? (
            <LoadingState label="Calculating storage breakdown..." />
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="text-3xl font-bold text-navy-900 dark:text-slate-100">{formatBytes(used)}</span>
                  <span className="ml-2 text-sm text-vault-muted">of {formatBytes(max)}</span>
                </div>
                <span className="text-xs text-vault-muted">{formatBytes(avail)} free</span>
              </div>

              <div className="h-3.5 w-full overflow-hidden rounded-full bg-porcelain-200">
                <div
                  className="h-full bg-philpzo-burgundy transition-all"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {(storage?.categories ?? []).map((cat) => {
                  const meta = CATEGORY_COLORS[cat.category] ?? {
                    label: cat.category,
                    color: "bg-slate-500",
                  };
                  return (
                    <div
                      key={cat.category}
                      className="rounded-xl border border-vault-border bg-porcelain-50 p-4"
                    >
                      <div className="flex items-center gap-2">
                        <span className={`h-3 w-3 rounded-sm ${meta.color}`} />
                        <span className="text-xs font-semibold text-navy-900 dark:text-slate-100">{meta.label}</span>
                      </div>
                      <p className="mt-2 text-lg font-bold text-navy-900 dark:text-slate-100">
                        {formatBytes(cat.total_bytes)}
                      </p>
                      <p className="text-xs text-vault-muted">
                        {cat.file_count} {cat.file_count === 1 ? "file" : "files"}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Link to="/app/files">
                  <Button size="sm">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Files
                  </Button>
                </Link>
                <Link to="/app/trash">
                  <Button size="sm" variant="outline">
                    <Trash2 className="h-3.5 w-3.5" />
                    Review Trash &amp; Reclaim Space
                  </Button>
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
