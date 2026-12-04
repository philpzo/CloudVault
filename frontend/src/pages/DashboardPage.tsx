import { useEffect, useState } from "react";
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
import { PREVIEW_QUOTA_BYTES } from "@/data/demoPreview";
import { useAuth } from "@/hooks/useAuth";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { fetchUserFiles } from "@/services/fileService";
import type { FileRecordItem } from "@/types/api";
import { formatBytes } from "@/utils/format";

export function DashboardPage() {
  const { accessToken } = useAuth();
  const { user, openModuleDialog, healthState, healthData, refreshHealth } =
    useOutletContext<AppShellContext>();

  const [recentFiles, setRecentFiles] = useState<FileRecordItem[]>([]);
  const [filesLoading, setFilesLoading] = useState(true);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setFilesLoading(true);
    fetchUserFiles(accessToken, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRecentFiles(res.items);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRecentFiles([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setFilesLoading(false);
        }
      });
    return () => controller.abort();
  }, [accessToken]);

  const quotaMaxBytes = user.storage_quota?.max_storage_bytes ?? PREVIEW_QUOTA_BYTES;
  const usedBytes = user.storage_quota?.used_storage_bytes ?? 0;
  const usedPercent = quotaMaxBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaMaxBytes) * 100)) : 0;

  const docBytes = recentFiles
    .filter((f) => f.category === "documents" || f.category === "code")
    .reduce((sum, f) => sum + f.size_bytes, 0);
  const mediaBytes = recentFiles
    .filter((f) => f.category === "images")
    .reduce((sum, f) => sum + f.size_bytes, 0);
  const archiveBytes = recentFiles
    .filter((f) => f.category === "archives")
    .reduce((sum, f) => sum + f.size_bytes, 0);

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
              <Badge variant={recentFiles.length > 0 ? "success" : "neutral"}>
                {recentFiles.length > 0 ? "MinIO Active" : "Empty"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">
              {recentFiles.length}
            </p>
            <p className="mt-2 text-xs text-vault-muted">
              Private bucket: <span className="font-mono">cloudvault-private</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Active Share Links</span>
              <Badge variant="neutral">Module 5</Badge>
            </div>
            <p className="mt-3 text-xl font-bold text-navy-900">0</p>
            <p className="mt-2 text-xs text-vault-muted">
              Expiring &amp; revocable links activate in later modules
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-vault-muted">Zero-Trust Posture</span>
              <Badge variant="success">Authenticated</Badge>
            </div>
            <p className="mt-3 truncate text-xl font-bold text-navy-900">
              {user.full_name}
            </p>
            <p className="mt-2 truncate text-xs text-vault-muted">
              Argon2id + JWT + Private MinIO S3
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Storage Usage + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Storage Utilization</CardTitle>
              <CardDescription>
                Real-time usage enforced against your PostgreSQL quota record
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
                  of {formatBytes(quotaMaxBytes)} allocated quota
                </span>
              </div>
              <span className="text-xs font-semibold text-navy-900">{usedPercent}%</span>
            </div>

            <div className="flex h-3 w-full overflow-hidden rounded-full bg-porcelain-200">
              {quotaMaxBytes > 0 ? (
                <>
                  <div
                    style={{ width: `${(docBytes / quotaMaxBytes) * 100}%` }}
                    className="bg-navy-900"
                    title={`Documents & Code: ${formatBytes(docBytes)}`}
                  />
                  <div
                    style={{ width: `${(mediaBytes / quotaMaxBytes) * 100}%` }}
                    className="bg-electric-500"
                    title={`Images: ${formatBytes(mediaBytes)}`}
                  />
                  <div
                    style={{ width: `${(archiveBytes / quotaMaxBytes) * 100}%` }}
                    className="bg-indigo-500"
                    title={`Archives: ${formatBytes(archiveBytes)}`}
                  />
                </>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-vault-border bg-porcelain-50 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-navy-900" />
                  <span className="text-xs font-medium text-navy-900">Documents &amp; Code</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-navy-900">
                  {formatBytes(docBytes)}
                </p>
              </div>
              <div className="rounded-lg border border-vault-border bg-porcelain-50 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-electric-500" />
                  <span className="text-xs font-medium text-navy-900">Images</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-navy-900">
                  {formatBytes(mediaBytes)}
                </p>
              </div>
              <div className="rounded-lg border border-vault-border bg-porcelain-50 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
                  <span className="text-xs font-medium text-navy-900">Archives</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-navy-900">
                  {formatBytes(archiveBytes)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>
              Direct MinIO uploads are live; folders and sharing arrive in Module 4+
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5">
            <Link to="/app/files" className="w-full">
              <Button variant="primary" className="w-full justify-between">
                <span className="inline-flex items-center gap-2">
                  <Upload className="h-4 w-4" />
                  Upload File to Private Bucket
                </span>
                <Badge variant="navy" className="border-navy-700 bg-navy-800 text-[10px]">
                  Live
                </Badge>
              </Button>
            </Link>

            <Link to="/app/folders" className="w-full">
              <Button variant="outline" className="w-full justify-between">
                <span className="inline-flex items-center gap-2">
                  <FolderPlus className="h-4 w-4 text-navy-800" />
                  Manage Nested Folders
                </span>
                <Badge variant="success" className="text-[10px]">
                  Live
                </Badge>
              </Button>
            </Link>

            <Button
              variant="outline"
              className="justify-between"
              onClick={() => openModuleDialog("Create Share Link", "Module 5 (Sharing)")}
            >
              <span className="inline-flex items-center gap-2">
                <Link2 className="h-4 w-4 text-electric-600" />
                Generate Expiring Share Link
              </span>
              <span className="text-xs text-vault-muted">Module 5</span>
            </Button>

            <Link
              to="/app/security"
              className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 px-4 py-2.5 text-sm font-medium text-navy-900 transition-colors hover:bg-porcelain-100"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-electric-600" />
                Review Security Posture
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
              Verified objects stored in your private MinIO bucket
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
          {filesLoading ? (
            <LoadingState label="Loading recent files..." rows={2} />
          ) : recentFiles.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-vault-border text-xs text-vault-muted">
                    <th className="pb-2.5 font-medium">File Name</th>
                    <th className="pb-2.5 font-medium">MIME Type</th>
                    <th className="pb-2.5 font-medium">Size</th>
                    <th className="pb-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vault-border/70">
                  {recentFiles.slice(0, 5).map((file) => (
                    <tr key={file.id} className="hover:bg-porcelain-50">
                      <td className="py-3 pr-4 font-medium text-navy-900">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4 text-electric-600" />
                          {file.original_filename}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-vault-muted">
                        {file.mime_type}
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
