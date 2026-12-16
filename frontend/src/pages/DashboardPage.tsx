import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  FileText,
  FolderPlus,
  HardDrive,
  Inbox,
  Link2,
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
  documents: { label: "Documents", barClass: "bg-philpzo-burgundy" },
  images: { label: "Images", barClass: "bg-electric-500" },
  archives: { label: "Archives", barClass: "bg-philpzo-gold" },
  code: { label: "Code & Config", barClass: "bg-emerald-500" },
};

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function DashboardPage() {
  const { accessToken } = useAuth();
  const { user } = useOutletContext<AppShellContext>();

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
          err instanceof Error ? err.message : "Failed to load workspace overview.",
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

  const clampedRingPercent = Math.max(0, Math.min(100, usedPercent));
  const strokeDashoffset =
    RING_CIRCUMFERENCE - (clampedRingPercent / 100) * RING_CIRCUMFERENCE;

  const categories = storage?.categories ?? [
    { category: "documents", file_count: 0, total_bytes: 0 },
    { category: "images", file_count: 0, total_bytes: 0 },
    { category: "archives", file_count: 0, total_bytes: 0 },
    { category: "code", file_count: 0, total_bytes: 0 },
  ];

  return (
    <div className="space-y-6">
      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {loadError}
        </div>
      ) : null}

      {/* Hero Vault Storage Banner */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-2xl border border-[#D6A84B]/25 bg-[#161216] p-6 text-stone-100 shadow-vault-3d lg:col-span-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-philpzo-burgundy/40 blur-3xl"
          />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-5">
              <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 128 128" aria-hidden="true">
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.1)"
                    strokeWidth="9"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#D6A84B"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-xl font-bold text-white">
                    {usedPercent}%
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.16em] text-[#D6A84B]">
                    Used
                  </span>
                </div>
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#D6A84B]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Private Vault
                  </span>
                  <Badge variant={user.email_verified ? "success" : "warning"}>
                    {user.email_verified ? "Verified" : "Verify Email"}
                  </Badge>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                    Storage Used
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {formatBytes(usedBytes)}{" "}
                    <span className="text-sm font-normal text-stone-400">
                      of {formatBytes(quotaMaxBytes)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-stone-300">
                    {formatBytes(availableBytes)} available ·{" "}
                    <Link
                      to="/app/storage"
                      className="font-semibold text-[#D6A84B] hover:underline"
                    >
                      Storage details
                    </Link>
                  </p>
                </div>

                <p className="truncate text-xs text-stone-400">{user.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:min-w-[230px] sm:grid-cols-1">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                  Vault Inventory
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-white">
                  {summary?.total_files ?? 0} files · {summary?.total_folders ?? 0} folders
                </p>
                <p className="mt-0.5 text-[11px] text-stone-400">
                  7d: {summary?.recent_uploads_count ?? 0} uploads ·{" "}
                  {summary?.recent_downloads_count ?? 0} downloads
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                  Controlled Sharing
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-white">
                  {summary?.active_shares ?? 0} shared links
                </p>
                <p className="mt-0.5 text-[11px] text-stone-400">
                  {summary?.expired_shares ?? 0} expired · {summary?.revoked_shares ?? 0} revoked
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-button Quick Action Dock */}
        <Card className="flex flex-col justify-between lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="font-display text-base">Quick Action Dock</CardTitle>
            <CardDescription>
              Direct workspace actions for files, folders, and sharing
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5">
            <Link to="/app/files" className="w-full">
              <Button variant="primary" size="sm" className="h-11 w-full justify-start gap-2 px-3">
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">Upload File</span>
              </Button>
            </Link>
            <Link to="/app/folders" className="w-full">
              <Button variant="outline" size="sm" className="h-11 w-full justify-start gap-2 px-3">
                <FolderPlus className="h-4 w-4 shrink-0" />
                <span className="truncate">My Folders</span>
              </Button>
            </Link>
            <Link to="/app/shared-with-me" className="w-full">
              <Button variant="outline" size="sm" className="h-11 w-full justify-start gap-2 px-3">
                <Inbox className="h-4 w-4 shrink-0" />
                <span className="truncate">Shared With Me</span>
              </Button>
            </Link>
            <Link to="/app/sharing" className="w-full">
              <Button variant="outline" size="sm" className="h-11 w-full justify-start gap-2 px-3">
                <Link2 className="h-4 w-4 shrink-0" />
                <span className="truncate">Share File</span>
              </Button>
            </Link>
          </CardContent>
        </Card>
      </section>

      {/* Split Bento: Category Storage Bars + Live Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-col gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display">Category Storage</CardTitle>
              <CardDescription>
                Space allocated across documents, images, archives, and code
              </CardDescription>
            </div>
            <Badge variant="success" className="w-fit">
              {formatBytes(usedBytes)} Used
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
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

            <div className="space-y-3">
              {categories.map((cat) => {
                const meta = CATEGORY_META[cat.category] ?? {
                  label: cat.category,
                  barClass: "bg-slate-500",
                };
                const catSharePct =
                  usedBytes > 0 ? Math.round((cat.total_bytes / usedBytes) * 100) : 0;

                return (
                  <div
                    key={cat.category}
                    className="rounded-xl border border-vault-border bg-porcelain-50/70 p-3 dark:bg-white/[0.02]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-sm ${meta.barClass}`} />
                        <span className="font-semibold text-vault-ink dark:text-stone-100">
                          {meta.label}
                        </span>
                        <span className="text-vault-muted">
                          ({cat.file_count} {cat.file_count === 1 ? "file" : "files"})
                        </span>
                      </div>
                      <span className="font-medium text-vault-ink dark:text-stone-100">
                        {formatBytes(cat.total_bytes)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-porcelain-200">
                      <div
                        style={{ width: `${cat.total_bytes > 0 ? Math.max(catSharePct, 3) : 0}%` }}
                        className={`h-full rounded-full ${meta.barClass}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-col gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display">Live Recent Activity</CardTitle>
              <CardDescription>
                Latest uploads, downloads, and sharing events
              </CardDescription>
            </div>
            <Link
              to="/app/activity"
              className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-philpzo-burgundy hover:underline dark:text-[#D6A84B]"
            >
              View All
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <LoadingState label="Loading recent activity..." rows={3} />
            ) : summary && summary.recent_activity.length > 0 ? (
              <ul className="space-y-2.5">
                {summary.recent_activity.slice(0, 5).map((event) => (
                  <li
                    key={event.id}
                    className="flex items-start gap-3 rounded-xl border border-vault-border bg-porcelain-50/70 px-3.5 py-2.5 dark:bg-white/[0.02]"
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-philpzo-burgundy/10 text-philpzo-burgundy dark:bg-[#D6A84B]/15 dark:text-[#D6A84B]">
                      <Activity className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-medium text-vault-ink dark:text-stone-100">
                        {event.detail}
                      </p>
                      <p className="mt-0.5 text-[11px] capitalize text-vault-muted">
                        {event.category} · {event.outcome}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-vault-border p-4 text-xs text-vault-muted">
                No recent file activity recorded yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Files Section */}
      <Card>
        <CardHeader className="flex-col gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="font-display">Recent Files</CardTitle>
            <CardDescription>
              Latest files saved inside your private CloudVault workspace
            </CardDescription>
          </div>
          <Link
            to="/app/files"
            className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-philpzo-burgundy hover:underline dark:text-[#D6A84B]"
          >
            Open My Files
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading recent files..." rows={2} />
          ) : recentFiles.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="hidden md:table-header-group">
                  <tr className="border-b border-vault-border text-xs text-vault-muted">
                    <th className="pb-2.5 font-medium">File Name</th>
                    <th className="pb-2.5 font-medium">Type</th>
                    <th className="pb-2.5 font-medium">Size</th>
                    <th className="pb-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vault-border/70">
                  {recentFiles.map((file) => (
                    <tr
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-porcelain-50/70 dark:hover:bg-white/[0.02] md:table-row"
                    >
                      <td className="w-full font-medium text-vault-ink dark:text-stone-100 md:w-auto md:py-3 md:pr-4">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-[#D6A84B]" />
                          <span className="truncate">{file.original_filename}</span>
                        </span>
                      </td>
                      <td className="text-xs capitalize text-vault-muted md:table-cell md:py-3 md:pr-4">
                        {file.category}
                      </td>
                      <td className="text-xs text-vault-body md:table-cell md:py-3 md:pr-4">
                        {formatBytes(file.size_bytes)}
                      </td>
                      <td className="ml-auto md:ml-0 md:table-cell md:py-3">
                        <Badge variant="success">Saved</Badge>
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
              badgeText="Ready"
              description="Upload your first file from My Files to keep it safe and ready for controlled sharing."
              action={
                <Link to="/app/files">
                  <Button size="sm">
                    <Upload className="h-3.5 w-3.5" />
                    Upload File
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
