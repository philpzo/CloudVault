import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Folder,
  FolderOpen,
  Inbox,
  Lock,
  MailCheck,
  RefreshCw,
} from "lucide-react";
import { ProtectedViewer } from "@/components/sharing/ProtectedViewer";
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
import { ApiError } from "@/services/apiClient";
import { requestEmailVerification } from "@/services/authService";
import {
  downloadRecipientShareFile,
  fetchRecipientPreviewDescriptor,
  fetchRecipientPreviewMediaUrl,
  fetchRecipientSharedFolder,
  fetchSharedWithMe,
} from "@/services/shareService";
import type {
  PreviewContentResponse,
  SharedFolderContentsResponse,
  SharedWithMeItem,
} from "@/types/api";
import { formatBytes } from "@/utils/format";

export function SharedWithMePage({
  mode = "all",
}: {
  mode?: "all" | "pending";
} = {}) {
  const { accessToken } = useAuth();
  const { user } = useOutletContext<AppShellContext>();

  const [items, setItems] = useState<SharedWithMeItem[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<SharedWithMeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Scoped folder explorer inside Shared with Me
  const [activeFolderShare, setActiveFolderShare] = useState<SharedWithMeItem | null>(null);
  const [folderContents, setFolderContents] = useState<SharedFolderContentsResponse | null>(null);
  const [folderLoading, setFolderLoading] = useState(false);

  // Protected viewer modal state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerShare, setViewerShare] = useState<SharedWithMeItem | null>(null);
  const [viewerTargetFileId, setViewerTargetFileId] = useState<string | undefined>(undefined);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewerPreview, setViewerPreview] = useState<PreviewContentResponse | null>(null);
  const [viewerMediaUrl, setViewerMediaUrl] = useState<string | null>(null);

  const loadSharedItems = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setPageError(null);
      try {
        const res = await fetchSharedWithMe(accessToken, signal);
        if (!signal?.aborted) {
          setItems(res.items);
          setPendingInvitations(res.pending_invitations);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setPageError(
            err instanceof ApiError ? err.message : "Failed to load shared files.",
          );
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSharedItems(controller.signal);
    return () => controller.abort();
  }, [loadSharedItems]);

  useEffect(() => {
    return () => {
      if (viewerMediaUrl) {
        URL.revokeObjectURL(viewerMediaUrl);
      }
    };
  }, [viewerMediaUrl]);

  function clearMediaUrl() {
    setViewerMediaUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  async function handleOpenFolder(share: SharedWithMeItem, subFolderId?: string) {
    if (!accessToken) return;
    setActiveFolderShare(share);
    setFolderLoading(true);
    setPageError(null);
    try {
      const contents = await fetchRecipientSharedFolder(
        accessToken,
        share.share_id,
        subFolderId,
      );
      setFolderContents(contents);
      void loadSharedItems();
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : "Unable to open shared folder.",
      );
    } finally {
      setFolderLoading(false);
    }
  }

  async function handleOpenPreview(share: SharedWithMeItem, fileId?: string) {
    if (!accessToken) return;
    clearMediaUrl();
    setViewerShare(share);
    setViewerTargetFileId(fileId);
    setViewerOpen(true);
    setViewerLoading(true);
    setViewerError(null);
    setViewerPreview(null);

    try {
      const targetMime =
        fileId && folderContents
          ? folderContents.files.find((f) => f.id === fileId)?.mime_type
          : share.mime_type;
      const shouldPreloadMedia =
        Boolean(targetMime) &&
        (targetMime!.startsWith("image/") ||
          targetMime === "application/pdf" ||
          targetMime!.startsWith("video/"));

      if (shouldPreloadMedia) {
        const [desc, objectUrl] = await Promise.all([
          fetchRecipientPreviewDescriptor(accessToken, share.share_id, fileId),
          fetchRecipientPreviewMediaUrl(accessToken, share.share_id, fileId),
        ]);
        setViewerPreview(desc);
        setViewerMediaUrl(objectUrl);
      } else {
        const desc = await fetchRecipientPreviewDescriptor(
          accessToken,
          share.share_id,
          fileId,
        );
        setViewerPreview(desc);
        if (desc.supports_inline_stream) {
          const objectUrl = await fetchRecipientPreviewMediaUrl(
            accessToken,
            share.share_id,
            fileId,
          );
          setViewerMediaUrl(objectUrl);
        }
      }
      void loadSharedItems();
    } catch (err) {
      setViewerError(
        err instanceof ApiError ? err.message : "Unable to load protected preview.",
      );
    } finally {
      setViewerLoading(false);
    }
  }

  async function handleDownload(shareId: string, fileId?: string, fallbackName?: string) {
    if (!accessToken) return;
    setPageError(null);
    try {
      await downloadRecipientShareFile(accessToken, shareId, fileId, fallbackName);
      setNotice("File download started cleanly.");
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : "Download blocked or failed.",
      );
    }
  }

  async function handleResendVerification() {
    if (!accessToken) return;
    setPageError(null);
    try {
      const res = await requestEmailVerification(accessToken);
      setNotice(res.message);
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : "Unable to send verification link.",
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Editorial Top Summary Strip */}
      <Card className="overflow-hidden border-vault-border/90">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0 bg-philpzo-ivory-light/60 dark:bg-porcelain-100/50">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-philpzo-burgundy dark:text-philpzo-gold">
              Inbound Workspace
            </p>
            <CardTitle className="mt-0.5 font-serif text-xl tracking-tight">
              {mode === "pending" ? "Pending Invitations" : "Shared With Me"}
            </CardTitle>
            <CardDescription className="mt-1">
              {mode === "pending"
                ? `Invitations addressed to ${user.email} that require email verification before opening.`
                : `Files and folders shared directly with ${user.email}. Permissions and 15-minute View-Only windows are enforced automatically.`}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={user.email_verified ? "success" : "warning"}>
              {user.email_verified ? "Verified Recipient" : "Email Unverified"}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadSharedItems()}
              isLoading={isLoading}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <div className="grid divide-y divide-vault-border/70 border-t border-vault-border/70 bg-white dark:bg-porcelain-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-xs font-medium text-vault-muted">Active Incoming Shares</span>
            <span className="font-serif text-xl font-semibold text-vault-ink">{items.length}</span>
          </div>
          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-xs font-medium text-vault-muted">Pending Verification</span>
            <span className="font-serif text-xl font-semibold text-vault-ink">
              {pendingInvitations.length}
            </span>
          </div>
        </div>
      </Card>

      {pageError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline hover:text-emerald-900"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Pending Email Verification Invitations */}
      {mode === "pending" && pendingInvitations.length === 0 && !isLoading ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<MailCheck className="h-5 w-5" />}
              title="No pending invitations"
              description="All shared files and folders for your verified email appear in Shared With Me."
            />
          </CardContent>
        </Card>
      ) : null}

      {pendingInvitations.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MailCheck className="h-4 w-4 text-amber-600" />
                Pending Invitations ({pendingInvitations.length})
              </CardTitle>
              <CardDescription>
                Verify your email address to activate these incoming shares securely.
              </CardDescription>
            </div>
            {!user.email_verified ? (
              <Button size="sm" onClick={() => void handleResendVerification()}>
                Send Verification Link
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingInvitations.map((invite) => (
              <div
                key={invite.share_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white px-4 py-3 dark:border-amber-500/30 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                    {invite.resource_name}
                  </p>
                  <p className="text-xs text-vault-muted">
                    From {invite.owner_name} ({invite.owner_email}) •{" "}
                    {invite.permission_mode === "view_only"
                      ? `View Only (${invite.view_duration_minutes ?? 15} min)`
                      : "View and Download"}
                  </p>
                </div>
                <Badge variant="warning">Pending Verification</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Scoped Shared Folder Explorer */}
      {activeFolderShare && folderContents ? (
        <Card className="overflow-hidden border-vault-border/90">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 bg-philpzo-ivory-light/50 dark:bg-porcelain-100/50">
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-vault-muted">
                <button
                  type="button"
                  onClick={() => {
                    setActiveFolderShare(null);
                    setFolderContents(null);
                  }}
                  className="font-medium text-philpzo-burgundy hover:underline dark:text-philpzo-gold"
                >
                  Shared with Me
                </button>
                {folderContents.breadcrumbs.map((crumb) => (
                  <span key={crumb.id} className="inline-flex items-center gap-1.5">
                    <ChevronRight className="h-3.5 w-3.5" />
                    <button
                      type="button"
                      onClick={() => void handleOpenFolder(activeFolderShare, crumb.id)}
                      className="font-medium text-vault-ink transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      {crumb.name}
                    </button>
                  </span>
                ))}
              </div>
              <CardTitle className="mt-1.5 flex items-center gap-2 font-serif text-lg">
                <FolderOpen className="h-5 w-5 text-philpzo-burgundy dark:text-philpzo-gold" />
                {folderContents.current_folder_name}
              </CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={folderContents.allow_download ? "accent" : "warning"}>
                {folderContents.allow_download ? "View & Download" : "View Only"}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setActiveFolderShare(null);
                  setFolderContents(null);
                }}
              >
                Back to List
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {folderLoading ? (
              <LoadingState label="Loading shared folder contents..." />
            ) : (
              <>
                {folderContents.subfolders.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {folderContents.subfolders.map((sf) => (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => void handleOpenFolder(activeFolderShare, sf.id)}
                        className="flex items-center gap-3 rounded-xl border border-vault-border bg-philpzo-ivory-light/70 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-philpzo-burgundy/40 hover:shadow-subtle dark:bg-porcelain-100 dark:hover:border-philpzo-gold/40"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-philpzo-burgundy/20 bg-white text-philpzo-burgundy dark:border-philpzo-gold/30 dark:bg-philpzo-gold/10 dark:text-philpzo-gold">
                          <Folder className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-vault-ink">
                            {sf.name}
                          </p>
                          <p className="text-xs text-vault-muted">
                            {sf.subfolder_count} folders • {sf.file_count} files
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}

                {folderContents.files.length === 0 && folderContents.subfolders.length === 0 ? (
                  <EmptyState
                    icon={<FolderOpen className="h-5 w-5" />}
                    title="Empty shared folder"
                    description="No active files or subfolders are inside this directory."
                  />
                ) : (
                  <div className="divide-y divide-vault-border rounded-xl border border-vault-border bg-white dark:bg-slate-900">
                    {folderContents.files.map((file) => (
                      <div
                        key={file.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                            {file.original_filename}
                          </p>
                          <p className="text-xs text-vault-muted">
                            {file.mime_type} • {formatBytes(file.size_bytes)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleOpenPreview(activeFolderShare, file.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Preview
                          </Button>
                          {folderContents.allow_download ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                void handleDownload(
                                  activeFolderShare.share_id,
                                  file.id,
                                  file.original_filename,
                                )
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Main Shared with Me List */}
      {mode !== "pending" ? (
      <Card>
        <CardHeader className="bg-philpzo-ivory-light/50 dark:bg-porcelain-100/50">
          <CardTitle className="font-serif text-lg tracking-tight">
            Incoming Shares ({items.length})
          </CardTitle>
          <CardDescription>
            View-Only links start their timed viewing window only when you first open the resource.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6">
              <LoadingState label="Loading incoming shares..." />
            </div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Inbox className="h-5 w-5" />}
                title="Nothing shared with you yet"
                description="When someone shares a CloudVault file or folder with your email address, it will appear here automatically."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="hidden border-b border-vault-border bg-philpzo-ivory-light/70 text-xs text-vault-muted dark:bg-porcelain-100 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3 font-medium">Resource</th>
                    <th className="px-5 py-3 font-medium">Shared By</th>
                    <th className="px-5 py-3 font-medium">Permission</th>
                    <th className="px-5 py-3 font-medium">Session / Expiry</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vault-border/70">
                  {items.map((item) => (
                    <tr
                      key={item.share_id}
                      className="flex flex-col gap-2.5 p-4 transition-colors hover:bg-philpzo-ivory-light/60 dark:hover:bg-porcelain-200/40 md:table-row md:p-0"
                    >
                      <td className="md:px-5 md:py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-vault-border bg-philpzo-ivory-light text-philpzo-burgundy dark:bg-porcelain-200 dark:text-philpzo-gold">
                            {item.resource_type === "folder" ? (
                              <Folder className="h-4 w-4" />
                            ) : (
                              <Lock className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-vault-ink">
                              {item.resource_name}
                            </p>
                            <p className="text-xs text-vault-muted">
                              {item.resource_type === "folder"
                                ? "Shared folder"
                                : `${formatBytes(item.size_bytes)} • ${item.mime_type}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="text-xs md:table-cell md:px-5 md:py-3.5">
                        <p className="font-medium text-navy-900 dark:text-slate-100">{item.owner_name}</p>
                        <p className="text-vault-muted">{item.owner_email}</p>
                      </td>
                      <td className="md:table-cell md:px-5 md:py-3.5">
                        <Badge
                          variant={item.permission_mode === "view_only" ? "warning" : "accent"}
                        >
                          {item.permission_mode === "view_only"
                            ? `View Only (${item.view_duration_minutes ?? 15}m)`
                            : "View & Download"}
                        </Badge>
                      </td>
                      <td className="text-xs text-vault-muted md:table-cell md:px-5 md:py-3.5">
                        {item.viewer_session_expired ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                            <Clock className="h-3.5 w-3.5" />
                            Viewing session expired
                          </span>
                        ) : item.view_expires_at ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            Session ends {new Date(item.view_expires_at).toLocaleString()}
                          </span>
                        ) : (
                          <span>Link expires {new Date(item.expires_at).toLocaleString()}</span>
                        )}
                      </td>
                      <td className="md:table-cell md:px-5 md:py-3.5 md:text-right">
                        <div className="flex flex-wrap items-center gap-2 md:inline-flex">
                          {item.resource_type === "folder" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={item.viewer_session_expired}
                              onClick={() => void handleOpenFolder(item)}
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Open Folder
                            </Button>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={item.viewer_session_expired}
                                onClick={() => void handleOpenPreview(item)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </Button>
                              {item.allow_download ? (
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    void handleDownload(
                                      item.share_id,
                                      undefined,
                                      item.resource_name,
                                    )
                                  }
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Download
                                </Button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      ) : null}

      {viewerOpen ? (
        <ProtectedViewer
          preview={viewerPreview}
          mediaObjectUrl={viewerMediaUrl}
          isLoading={viewerLoading}
          errorMessage={viewerError}
          allowDownload={viewerShare?.allow_download ?? false}
          onDownload={
            viewerShare?.allow_download
              ? () =>
                  void handleDownload(
                    viewerShare.share_id,
                    viewerTargetFileId,
                    viewerPreview?.filename,
                  )
              : undefined
          }
          onSessionExpired={() => void loadSharedItems()}
          onClose={() => {
            clearMediaUrl();
            setViewerOpen(false);
            setViewerPreview(null);
            setViewerError(null);
          }}
        />
      ) : null}
    </div>
  );
}
