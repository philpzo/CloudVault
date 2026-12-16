import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  AlertCircle,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { VaultAmbientVFX } from "@/components/common/VaultAmbientVFX";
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
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import { requestEmailVerification } from "@/services/authService";
import {
  downloadPublicShareFile,
  fetchPublicPreviewDescriptor,
  fetchPublicPreviewMediaUrl,
  fetchPublicSharedFolder,
  fetchPublicShareInfo,
} from "@/services/shareService";
import type {
  PreviewContentResponse,
  PublicShareInfoV2,
  SharedFolderContentsResponse,
} from "@/types/api";
import { formatBytes } from "@/utils/format";

export function PublicSharePage() {
  const { token = "" } = useParams<{ token: string }>();
  const location = useLocation();
  const { accessToken, user, isInitializing } = useAuth();

  const [shareInfo, setShareInfo] = useState<PublicShareInfoV2 | null>(null);
  const [folderContents, setFolderContents] = useState<SharedFolderContentsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Protected preview modal state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerTargetFileId, setViewerTargetFileId] = useState<string | undefined>(undefined);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewerPreview, setViewerPreview] = useState<PreviewContentResponse | null>(null);
  const [viewerMediaUrl, setViewerMediaUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isInitializing || !token) return;
    const controller = new AbortController();
    setIsLoading(true);
    setErrorStatus(null);
    setErrorMessage(null);

    fetchPublicShareInfo(token, accessToken, controller.signal)
      .then((info) => {
        if (!controller.signal.aborted) {
          setShareInfo(info);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setShareInfo(null);
        if (err instanceof ApiError) {
          setErrorStatus(err.status);
          setErrorMessage(err.message);
        } else {
          setErrorMessage("Unable to validate share link.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [token, accessToken, isInitializing]);

  useEffect(() => {
    return () => {
      if (viewerMediaUrl) URL.revokeObjectURL(viewerMediaUrl);
    };
  }, [viewerMediaUrl]);

  function clearMediaUrl() {
    setViewerMediaUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  async function handleOpenFolder(subFolderId?: string) {
    setErrorMessage(null);
    try {
      const res = await fetchPublicSharedFolder(token, subFolderId, accessToken);
      setFolderContents(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorStatus(err.status);
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to open shared folder.");
      }
    }
  }

  async function handleOpenPreview(fileId?: string) {
    if (!shareInfo) return;
    clearMediaUrl();
    setViewerTargetFileId(fileId);
    setViewerOpen(true);
    setViewerLoading(true);
    setViewerError(null);
    setViewerPreview(null);

    try {
      const targetMime =
        fileId && folderContents
          ? folderContents.files.find((f) => f.id === fileId)?.mime_type
          : shareInfo.mime_type;
      const shouldPreloadMedia =
        Boolean(targetMime) &&
        (targetMime!.startsWith("image/") ||
          targetMime === "application/pdf" ||
          targetMime!.startsWith("video/"));

      if (shouldPreloadMedia) {
        const [desc, objectUrl] = await Promise.all([
          fetchPublicPreviewDescriptor(token, fileId, accessToken),
          fetchPublicPreviewMediaUrl(token, fileId, accessToken),
        ]);
        setViewerPreview(desc);
        setViewerMediaUrl(objectUrl);
      } else {
        const desc = await fetchPublicPreviewDescriptor(token, fileId, accessToken);
        setViewerPreview(desc);
        if (desc.supports_inline_stream) {
          const objectUrl = await fetchPublicPreviewMediaUrl(token, fileId, accessToken);
          setViewerMediaUrl(objectUrl);
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setViewerError(err.message);
      } else {
        setViewerError("Unable to open protected preview.");
      }
    } finally {
      setViewerLoading(false);
    }
  }

  async function handleDownload(fileId?: string, filename?: string) {
    if (!shareInfo) return;
    setDownloading(true);
    setErrorMessage(null);
    try {
      await downloadPublicShareFile(
        token,
        filename || shareInfo.filename,
        accessToken,
        fileId,
      );
      setShareInfo((prev) =>
        prev ? { ...prev, access_count: prev.access_count + 1 } : prev,
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorStatus(err.status);
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to download shared file.");
      }
    } finally {
      setDownloading(false);
    }
  }

  async function handleResendVerification() {
    if (!accessToken) return;
    try {
      const res = await requestEmailVerification(accessToken);
      setNotice(res.message);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Unable to send verification email.",
      );
    }
  }

  const isViewOnly = shareInfo?.permission_mode === "view_only" || shareInfo?.allow_download === false;
  const isPendingVerification = shareInfo?.invitation_status === "pending_verification";

  return (
    <div className="relative flex min-h-screen flex-col justify-center bg-porcelain-50 px-4 py-14 dark:bg-[#0C0A0C] sm:px-6">
      <VaultAmbientVFX variant="auth" />
      <div className="absolute right-4 top-4 z-10">
        <ScreenTypeSelector variant="compact" />
      </div>
      <div className="relative z-10 mx-auto w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="focus:outline-none">
            <CloudVaultLogo size="lg" />
          </Link>
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-vault-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-electric-600" />
            Zero-Trust Controlled File Share
          </p>
        </div>

        <Card className="shadow-elevated border-0 bg-[#FCFBF8]/95 dark:bg-[#151115]/90 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="text-lg">
              {shareInfo?.resource_type === "folder" ? "Shared Folder Access" : "Shared File Access"}
            </CardTitle>
            <CardDescription>
              Access is validated in real time against expiration, recipient identity, and revocation state.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {notice ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">
                {notice}
              </div>
            ) : null}

            {isLoading || isInitializing ? (
              <LoadingState label="Validating share link..." rows={2} />
            ) : errorStatus === 401 ? (
              <div className="space-y-4 rounded-xl border border-electric-100 bg-electric-50/70 p-5 text-center dark:border-electric-500/30 dark:bg-electric-500/10">
                <Lock className="mx-auto h-6 w-6 text-electric-600 dark:text-blue-400" />
                <div>
                  <p className="text-sm font-semibold text-navy-900 dark:text-slate-100">
                    Recipient Verification Required
                  </p>
                  <p className="mt-1 text-xs text-vault-body">
                    {errorMessage ?? "Sign in or create an account with the authorized recipient email to access this share."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link to="/login" state={{ from: location.pathname }}>
                    <Button size="sm" variant="primary">
                      Sign In to Access
                    </Button>
                  </Link>
                  <Link to="/register" state={{ from: location.pathname }}>
                    <Button size="sm" variant="outline">
                      Create Account
                    </Button>
                  </Link>
                </div>
              </div>
            ) : errorMessage && !shareInfo ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Share Unavailable</p>
                  <p className="mt-0.5">{errorMessage}</p>
                </div>
              </div>
            ) : shareInfo ? (
              <div className="space-y-4">
                {errorMessage ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                {isPendingVerification ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                    <div>
                      <p className="font-semibold">Email Verification Required</p>
                      <p className="mt-0.5">
                        Verify your email address before opening this pending invitation.
                      </p>
                    </div>
                    {user && !user.email_verified ? (
                      <Button size="sm" variant="outline" onClick={() => void handleResendVerification()}>
                        Resend Verification Email
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-vault-border bg-porcelain-50 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-vault-border bg-white text-electric-600 dark:bg-slate-900 dark:text-blue-400">
                      {shareInfo.resource_type === "folder" ? (
                        <Folder className="h-5 w-5" />
                      ) : (
                        <FileText className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                        {shareInfo.filename}
                      </p>
                      <p className="text-xs text-vault-muted">
                        {shareInfo.resource_type === "folder"
                          ? "Shared Folder"
                          : `${formatBytes(shareInfo.size_bytes)} • ${shareInfo.mime_type}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={isViewOnly ? "warning" : "accent"}>
                      {isViewOnly
                        ? `View Only (${shareInfo.view_duration_minutes ?? 15}m)`
                        : "View & Download"}
                    </Badge>
                    <Badge variant="success">Verified</Badge>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-vault-border bg-white p-3 text-xs text-vault-muted dark:bg-slate-900">
                  {shareInfo.owner_email ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Shared By</span>
                      <span className="break-all font-medium text-navy-900 dark:text-slate-100">
                        {shareInfo.owner_name ?? shareInfo.owner_email}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Link Expires
                    </span>
                    <span className="font-medium text-navy-900 dark:text-slate-100">
                      {new Date(shareInfo.expires_at).toLocaleString()}
                    </span>
                  </div>
                  {shareInfo.recipient_restricted && user ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Verified Recipient</span>
                      <span className="break-all font-medium text-navy-900 dark:text-slate-100">{user.email}</span>
                    </div>
                  ) : null}
                </div>

                {shareInfo.viewer_session_expired ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-900">
                    <p className="text-sm font-semibold">This viewing session has expired.</p>
                    <p className="mt-1">
                      Your View-Only window has ended on the server. Request a new share link from the sender if needed.
                    </p>
                  </div>
                ) : shareInfo.resource_type === "folder" ? (
                  <div className="space-y-3">
                    {!folderContents ? (
                      <Button
                        size="lg"
                        className="w-full"
                        disabled={isPendingVerification}
                        onClick={() => void handleOpenFolder()}
                      >
                        <FolderOpen className="h-4 w-4" />
                        Open Shared Folder
                      </Button>
                    ) : (
                      <div className="space-y-3 rounded-xl border border-vault-border bg-white p-4 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center gap-1 text-xs text-vault-muted">
                          {folderContents.breadcrumbs.map((crumb, idx) => (
                            <span key={crumb.id} className="inline-flex items-center gap-1">
                              {idx > 0 ? <ChevronRight className="h-3 w-3" /> : null}
                              <button
                                type="button"
                                onClick={() => void handleOpenFolder(crumb.id)}
                                className="font-medium text-navy-800 hover:text-electric-600 dark:text-slate-200 dark:hover:text-blue-400"
                              >
                                {crumb.name}
                              </button>
                            </span>
                          ))}
                        </div>

                        {folderContents.subfolders.length > 0 ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {folderContents.subfolders.map((sf) => (
                              <button
                                key={sf.id}
                                type="button"
                                onClick={() => void handleOpenFolder(sf.id)}
                                className="flex items-center gap-2 rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2 text-left text-xs font-medium text-navy-900 hover:border-electric-400 dark:text-slate-100"
                              >
                                <Folder className="h-4 w-4 text-electric-600" />
                                <span className="truncate">{sf.name}</span>
                              </button>
                            ))}
                          </div>
                        ) : null}

                        <div className="divide-y divide-vault-border rounded-lg border border-vault-border">
                          {folderContents.files.length === 0 ? (
                            <p className="p-3 text-xs text-vault-muted">No files inside this folder.</p>
                          ) : (
                            folderContents.files.map((file) => (
                              <div
                                key={file.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-navy-900 dark:text-slate-100">
                                    {file.original_filename}
                                  </p>
                                  <p className="text-vault-muted">{formatBytes(file.size_bytes)}</p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void handleOpenPreview(file.id)}
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Preview
                                  </Button>
                                  {!isViewOnly && shareInfo.allow_download ? (
                                    <Button
                                      size="sm"
                                      onClick={() =>
                                        void handleDownload(file.id, file.original_filename)
                                      }
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      Download
                                    </Button>
                                  ) : null}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="lg"
                      variant={isViewOnly ? "primary" : "outline"}
                      className="flex-1"
                      disabled={isPendingVerification}
                      onClick={() => void handleOpenPreview()}
                    >
                      <Eye className="h-4 w-4" />
                      {isViewOnly ? "Open Protected Viewer" : "Preview File"}
                    </Button>
                    {!isViewOnly && shareInfo.allow_download ? (
                      <Button
                        size="lg"
                        variant="primary"
                        className="flex-1"
                        disabled={isPendingVerification}
                        isLoading={downloading}
                        onClick={() => void handleDownload()}
                      >
                        <Download className="h-4 w-4" />
                        {downloading ? "Streaming securely..." : "Download File"}
                      </Button>
                    ) : null}
                  </div>
                )}

                {user ? (
                  <div className="text-center">
                    <Link
                      to="/app/shared-with-me"
                      className="text-xs font-medium text-electric-600 hover:underline"
                    >
                      View all incoming shares in Shared with Me &rarr;
                    </Link>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {viewerOpen ? (
        <ProtectedViewer
          preview={viewerPreview}
          mediaObjectUrl={viewerMediaUrl}
          isLoading={viewerLoading}
          errorMessage={viewerError}
          allowDownload={!isViewOnly && Boolean(shareInfo?.allow_download)}
          onDownload={
            !isViewOnly && shareInfo?.allow_download
              ? () => void handleDownload(viewerTargetFileId, viewerPreview?.filename)
              : undefined
          }
          onSessionExpired={() => {
            setShareInfo((prev) =>
              prev ? { ...prev, viewer_session_expired: true } : prev,
            );
          }}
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
