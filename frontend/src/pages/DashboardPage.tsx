import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  FileText,
  FolderPlus,
  HardDrive,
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
import {
  PREVIEW_FILES,
  PREVIEW_QUOTA_BYTES,
  PREVIEW_STORAGE_BREAKDOWN,
} from "@/data/demoPreview";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { formatBytes } from "@/utils/format";

export function DashboardPage() {
  const { showPreviewData, openModuleDialog, healthState, healthData, refreshHealth } =
    useOutletContext<AppShellContext>();

  const totalPreviewUsed = PREVIEW_STORAGE_BREAKDOWN.reduce(
    (sum, item) => sum + item.bytes,
    0,
  );
  const usedBytes = showPreviewData ? totalPreviewUsed : 0;
  const usedPercent = Math.round((usedBytes / PREVIEW_QUOTA_BYTES) * 100);

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Backend API Status</span>
              <Badge variant={healthState === "online" ? "success" : "warning"}>
                {healthState === "online" ? "Live" : healthState === "checking" ? "Checking" : "Offline"}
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
              <span className="font-mono">/api/v1/health</span>
              <button
                type="button"
                onClick={() => void refreshHealth()}
                className="font-medium text-electric-600 hover:text-electric-700"
              >
                Re-check
              </button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Stored Objects</span>
              <Badge variant={showPreviewData ? "preview" : "neutral"}>
                {showPreviewData ? "Sample Preview" : "Empty"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {showPreviewData ? PREVIEW_FILES.length : 0}
            </p>
            <p className="mt-2 text-xs text-vault-muted">
              Private MinIO bucket target: <span className="font-mono">cloudvault-private</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Active Share Links</span>
              <Badge variant={showPreviewData ? "preview" : "neutral"}>
                {showPreviewData ? "Sample Preview" : "None"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {showPreviewData ? "2" : "0"}
            </p>
            <p className="mt-2 text-xs text-vault-muted">
              Expiring &amp; revocable links activate in later modules
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Zero-Trust Posture</span>
              <Badge variant="accent">Foundation</Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">Bucket Private</p>
            <p className="mt-2 text-xs text-vault-muted">
              Anonymous S3 access disabled; auth pending Module 2
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Storage Usage Preview + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Storage Usage Preview</CardTitle>
              <CardDescription>
                Allocation breakdown across encrypted object categories
              </CardDescription>
            </div>
            <Badge variant={showPreviewData ? "preview" : "neutral"}>
              {showPreviewData ? "Preview Fixture" : "0 B Used"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-2xl font-bold text-navy-900">
                  {formatBytes(usedBytes)}
                </span>
                <span className="ml-2 text-xs text-vault-muted">
                  of {formatBytes(PREVIEW_QUOTA_BYTES)} local quota template
                </span>
              </div>
              <span className="text-xs font-semibold text-navy-900">{usedPercent}%</span>
            </div>

            <div className="flex h-3 w-full overflow-hidden rounded-full bg-porcelain-200">
              {showPreviewData
                ? PREVIEW_STORAGE_BREAKDOWN.map((segment) => {
                    const widthPct = (segment.bytes / PREVIEW_QUOTA_BYTES) * 100;
                    return (
                      <div
                        key={segment.label}
                        style={{ width: `${widthPct}%` }}
                        className={segment.colorClass}
                        title={`${segment.label}: ${formatBytes(segment.bytes)}`}
                      />
                    );
                  })
                : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {PREVIEW_STORAGE_BREAKDOWN.map((segment) => (
                <div
                  key={segment.label}
                  className="rounded-lg border border-vault-border bg-porcelain-50 p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-sm ${segment.colorClass}`} />
                    <span className="text-xs font-medium text-navy-900">
                      {segment.label}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-navy-900">
                    {showPreviewData ? formatBytes(segment.bytes) : "0 B"}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>
              Module 1 UI controls preview upcoming vault workflows
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5">
            <Button
              variant="primary"
              className="justify-between"
              onClick={() => openModuleDialog("Upload File", "Module 3 (Storage)")}
            >
              <span className="inline-flex items-center gap-2">
                <Upload className="h-4 w-4" />
                Upload Encrypted File
              </span>
              <Badge variant="navy" className="border-navy-700 bg-navy-800 text-[10px]">
                Planned
              </Badge>
            </Button>

            <Button
              variant="outline"
              className="justify-between"
              onClick={() => openModuleDialog("Create Folder", "Module 3 (Folders)")}
            >
              <span className="inline-flex items-center gap-2">
                <FolderPlus className="h-4 w-4 text-navy-800" />
                Create Vault Folder
              </span>
              <span className="text-xs text-vault-muted">Module 3</span>
            </Button>

            <Button
              variant="outline"
              className="justify-between"
              onClick={() => openModuleDialog("Create Share Link", "Module 4 (Sharing)")}
            >
              <span className="inline-flex items-center gap-2">
                <Link2 className="h-4 w-4 text-electric-600" />
                Generate Expiring Share Link
              </span>
              <span className="text-xs text-vault-muted">Module 4</span>
            </Button>

            <Link
              to="/app/security"
              className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 px-4 py-2.5 text-sm font-medium text-navy-900 transition-colors hover:bg-porcelain-100"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-electric-600" />
                Review Security Architecture
              </span>
              <ArrowUpRight className="h-4 w-4 text-vault-muted" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Recent Files Section */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Recent Files</CardTitle>
            <CardDescription>
              Latest objects registered in your CloudVault workspace
            </CardDescription>
          </div>
          <Link
            to="/app/files"
            className="inline-flex items-center gap-1 text-xs font-semibold text-electric-600 hover:text-electric-700"
          >
            Open Files View
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {healthState === "checking" && !showPreviewData ? (
            <LoadingState label="Checking backend connectivity..." rows={2} />
          ) : showPreviewData ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-vault-border text-xs text-vault-muted">
                    <th className="pb-2.5 font-medium">File Name</th>
                    <th className="pb-2.5 font-medium">Folder</th>
                    <th className="pb-2.5 font-medium">Size</th>
                    <th className="pb-2.5 font-medium">Storage Posture</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vault-border/70">
                  {PREVIEW_FILES.map((file) => (
                    <tr key={file.id} className="hover:bg-porcelain-50">
                      <td className="py-3 pr-4 font-medium text-navy-900">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4 text-electric-600" />
                          {file.name}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-vault-muted">
                        {file.folderPath}
                      </td>
                      <td className="py-3 pr-4 text-xs text-vault-body">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="py-3">
                        <Badge variant="preview">{file.encryptionLabel}</Badge>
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
              badgeText="Module 1 Empty State"
              description="Your CloudVault bucket is initialized cleanly with zero objects. File upload endpoints and metadata persistence will be enabled in upcoming modules."
              action={
                <Button
                  size="sm"
                  onClick={() => openModuleDialog("Upload File", "Module 3 (Storage)")}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload File
                </Button>
              }
              secondaryAction={
                <Link to="/app/activity">
                  <Button size="sm" variant="outline">
                    <Activity className="h-3.5 w-3.5" />
                    View Activity Shell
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
