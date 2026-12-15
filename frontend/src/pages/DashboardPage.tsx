import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  FileText,
  FolderPlus,
  HardDrive,
  Link2,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import {
  fetchDashboardRecentFiles,
  fetchDashboardStorage,
  fetchDashboardSummary,
} from "@/services/dashboardService";
import type {
  DashboardStorageResponse,
  DashboardSummaryResponse,
  FileRecordItem,
} from "@/types/api";
import { formatBytes } from "@/utils/format";

const CATEGORY_META: Record<string, { label: string; barClass: string }> = {
  documents: { label: "Documents", barClass: "bg-navy-900" },
  images: { label: "Images", barClass: "bg-electric-500" },
  archives: { label: "Archives", barClass: "bg-indigo-500" },
  code: { label: "Code & Config", barClass: "bg-emerald-500" },
};

export function DashboardPage() {
  const { accessToken } = useAuth();
  const { user, healthState, healthData, dbHealth, refreshHealth } =
    useOutletContext<AppShellContext>();

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [storage, setStorage] = useState<DashboardStorageResponse | null>(null);
  const [recentFiles, setRecentFiles] = useState<FileRecordItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    Promise.all([
      fetchDashboardSummary(accessToken, controller.signal),
      fetchDashboardStorage(accessToken, controller.signal),
      fetchDashboardRecentFiles(accessToken, 6, controller.signal),
    ])
      .then(([summaryRes, storageRes, recentRes]) => {
        if (controller.signal.aborted) return;
        setSummary(summaryRes);
        setStorage(storageRes);
        setRecentFiles(recentRes.items);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadError(
          err instanceof Error ? err.message : "Failed to load dashboard analytics.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [accessToken]);

  const quotaMaxBytes =
    storage?.max_bytes ??
    summary?.storage_max_bytes ??
    user.storage_quota?.max_storage_bytes ??
    0;
  const usedBytes =
    storage?.used_bytes ??
    summary?.storage_used_bytes ??
    user.storage_quota?.used_storage_bytes ??
    0;
  const availableBytes =
    storage?.available_bytes ??
    summary?.storage_available_bytes ??
    Math.max(0, quotaMaxBytes - usedBytes);
  const usedPercent =
    storage?.usage_percent ??
    (quotaMaxBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaMaxBytes) * 100)) : 0);

  const categories = storage?.categories ?? [
    { category: "documents", file_count: 0, total_bytes: 0 },
    { category: "images", file_count: 0, total_bytes: 0 },
    { category: "archives", file_count: 0, total_bytes: 0 },
    { category: "code", file_count: 0, total_bytes: 0 },
  ];

  const securityAlerts = summary?.security_alerts_count ?? 0;

  return (
    <div className="space-y-6">
      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {loadError}
        </div>
      ) : null}

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Backend API Status</span>
              <Badge variant={healthState === "online" ? "success" : "warning"}>
                {healthState === "online"
                  ? "Live"
                  : healthState === "checking"
                    ? "Checking"
                    : "Offline"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {healthState === "online"
                ? healthData?.status ?? "healthy"
                : healthState === "checking"
                  ? "Checking..."
                  : "Unreachable"}
            </p>
            <div className="mt-2 flex items-center justify-between text-xs text-vault-muted">
              <span>
                DB:{" "}
                {dbHealth?.database ??
                  (healthState === "online" ? "checking" : "unreachable")}
              </span>
              <button
                type="button"
                onClick={() => void refreshHealth()}
                className="font-semibold text-electric-600 hover:underline"
              >
                Refresh
              </button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Files &amp; Folders</span>
              <Badge variant={(summary?.total_files ?? 0) > 0 ? "accent" : "neutral"}>
                {(summary?.total_files ?? 0) > 0 ? "Indexed" : "Empty"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {summary?.total_files ?? 0} files · {summary?.total_folders ?? 0} folders
            </p>
            <p className="mt-2 text-xs text-vault-muted">
              7d activity: {summary?.recent_uploads_count ?? 0} uploads ·{" "}
              {summary?.recent_downloads_count ?? 0} downloads
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Share Links</span>
              <Badge variant={(summary?.active_shares ?? 0) > 0 ? "success" : "neutral"}>
                {(summary?.active_shares ?? 0) > 0 ? "Active" : "None"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {summary?.active_shares ?? 0} active
            </p>
            <p className="mt-2 text-xs text-vault-muted">
              {summary?.expired_shares ?? 0} expired · {summary?.revoked_shares ?? 0} revoked
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Security Audit (7d)</span>
              <Badge variant={securityAlerts > 0 ? "warning" : "success"}>
                {securityAlerts > 0 ? `${securityAlerts} Alerts` : "Clean"}
              </Badge>
            </div>
            <p className="mt-3 flex items-center gap-2 truncate text-xl font-bold text-navy-900">
              {securityAlerts > 0 ? (
                <ShieldAlert className="h-5 w-5 text-amber-600" />
              ) : (
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
              )}
              {securityAlerts} denied / warnings
            </p>
            <p className="mt-2 truncate text-xs text-vault-muted">
              Account: {user.email}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Storage Utilization + Activity & Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Storage Utilization</CardTitle>
              <CardDescription>
                Authoritative usage calculated from active PostgreSQL file records
              </CardDescription>
            </div>
            <Badge variant="success">{formatBytes(usedBytes)} Used</Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-2xl font-bold text-navy-900">
                  {formatBytes(usedBytes)}
                </span>
                <span className="ml-2 text-xs text-vault-muted">
                  of {formatBytes(quotaMaxBytes)} allocated ({formatBytes(availableBytes)} available)
                </span>
              </div>
              <span className="text-xs font-semibold text-navy-900">{usedPercent}%</span>
            </div>

            <div className="flex h-3 w-full overflow-hidden rounded-full bg-porcelain-200">
              {quotaMaxBytes > 0
                ? categories.map((cat) => {
                    const meta = CATEGORY_META[cat.category] ?? {
                      label: cat.category,
                      barClass: "bg-slate-500",
                    };
                    const widthPct = (cat.total_bytes / quotaMaxBytes) * 100;
                    if (widthPct <= 0) return null;
                    return (
                      <div
                        key={cat.category}
                        style={{ width: `${Math.max(widthPct, 1)}%` }}
                        className={meta.barClass}
                        title={`${meta.label}: ${formatBytes(cat.total_bytes)} (${cat.file_count} files)`}
                      />
                    );
                  })
                : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map((cat) => {
                const meta = CATEGORY_META[cat.category] ?? {
                  label: cat.category,
                  barClass: "bg-slate-500",
                };
                return (
                  <div
                    key={cat.category}
                    className="rounded-lg border border-vault-border bg-porcelain-50 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-sm ${meta.barClass}`} />
                      <span className="text-xs font-medium text-navy-900">{meta.label}</span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-navy-900">
                      {formatBytes(cat.total_bytes)}
                    </p>
                    <p className="text-[11px] text-vault-muted">
                      {cat.file_count} {cat.file_count === 1 ? "file" : "files"}
                    </p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Account Activity</CardTitle>
              <CardDescription>
                Latest audited actions recorded for your account
              </CardDescription>
            </div>
            <Link
              to="/app/activity"
              className="inline-flex items-center gap-1 text-xs font-semibold text-electric-600 hover:text-electric-700"
            >
              Full Audit Log
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? (
              <LoadingState label="Loading recent audit events..." rows={2} />
            ) : summary && summary.recent_activity.length > 0 ? (
              <ul className="space-y-2.5">
                {summary.recent_activity.slice(0, 4).map((event) => (
                  <li
                    key={event.id}
                    className="rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-navy-900">
                        {event.action}
                      </span>
                      <Badge
                        variant={
                          event.outcome === "denied"
                            ? "danger"
                            : event.outcome === "warning"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {event.outcome ?? event.category}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-vault-muted">
                      {event.detail}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-vault-muted">
                No recent audit events recorded yet.
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1">
              <Link to="/app/files" className="w-full">
                <Button variant="primary" size="sm" className="w-full justify-center gap-1.5">
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </Button>
              </Link>
              <Link to="/app/folders" className="w-full">
                <Button variant="outline" size="sm" className="w-full justify-center gap-1.5">
                  <FolderPlus className="h-3.5 w-3.5" />
                  Folders
                </Button>
              </Link>
              <Link to="/app/sharing" className="w-full">
                <Button variant="outline" size="sm" className="w-full justify-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" />
                  Share
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Files Section */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Recent Files</CardTitle>
            <CardDescription>
              Latest active objects stored in your private MinIO bucket
            </CardDescription>
          </div>
          <Link
            to="/app/files"
            className="inline-flex items-center gap-1 text-xs font-semibold text-electric-600 hover:text-electric-700"
          >
            Open Files &amp; Upload
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading recent files..." rows={2} />
          ) : recentFiles.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-vault-border text-xs text-vault-muted">
                    <th className="pb-2.5 font-medium">File Name</th>
                    <th className="pb-2.5 font-medium">Category</th>
                    <th className="pb-2.5 font-medium">Size</th>
                    <th className="pb-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vault-border/70">
                  {recentFiles.map((file) => (
                    <tr key={file.id} className="hover:bg-porcelain-50">
                      <td className="py-3 pr-4 font-medium text-navy-900">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4 text-electric-600" />
                          {file.original_filename}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-vault-muted">
                        {file.category} ({file.mime_type})
                      </td>
                      <td className="py-3 pr-4 text-xs text-vault-body">
                        {formatBytes(file.size_bytes)}
                      </td>
                      <td className="py-3">
                        <Badge variant="success">Verified</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<HardDrive className="h-5 w-5" />}
              title="No files stored yet"
              badgeText="Ready for Upload"
              description="Upload your first file from the Files workspace to store it privately in MinIO and track usage here."
              action={
                <Link to="/app/files">
                  <Button size="sm">
                    <Upload className="h-3.5 w-3.5" />
                    Go to Upload
                  </Button>
                </Link>
              }
              secondaryAction={
                <Link to="/app/activity">
                  <Button size="sm" variant="outline">
                    <Activity className="h-3.5 w-3.5" />
                    View Activity
                  </Button>
                </Link>
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
