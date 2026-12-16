import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Clock,
  Download,
  FolderOpen,
  RotateCcw,
  Share2,
  Star,
  Trash2,
} from "lucide-react";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { CreateShareDialog } from "@/components/sharing/CreateShareDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import {
  deleteFile,
  fetchUserFiles,
  getFileDownloadUrl,
  moveFileToTrash,
  restoreTrashedFile,
  toggleFileStar,
} from "@/services/fileService";
import type { FileRecordItem } from "@/types/api";
import { formatBytes } from "@/utils/format";

interface WorkspaceCollectionPageProps {
  mode: "recent" | "starred" | "trash";
}

const MODE_COPY = {
  recent: {
    title: "Recent Files",
    description: "Your latest uploaded files ordered newest first",
    emptyTitle: "No recent files yet",
    emptyDesc: "Upload files in My Files to see your latest items here.",
  },
  starred: {
    title: "Starred Files",
    description: "Quick access to important documents you marked as starred",
    emptyTitle: "No starred files yet",
    emptyDesc: "Click the star icon on any file to pin it here for fast access.",
  },
  trash: {
    title: "Trash",
    description: "Restore files back into your workspace or delete them permanently",
    emptyTitle: "Trash is empty",
    emptyDesc: "Files you move to Trash can be restored or permanently removed here.",
  },
} as const;

export function WorkspaceCollectionPage({ mode }: WorkspaceCollectionPageProps) {
  const { accessToken, reloadProfile } = useAuth();
  const [files, setFiles] = useState<FileRecordItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<FileRecordItem | null>(null);

  const loadItems = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchUserFiles(
          accessToken,
          {
            page: 1,
            page_size: 50,
            sort_by: "date",
            sort_order: "desc",
            starred: mode === "starred" ? true : undefined,
            trashed: mode === "trash",
          },
          signal,
        );
        if (!signal?.aborted) {
          setFiles(res.items);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof ApiError ? err.message : "Failed to load files.");
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken, mode],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadItems(controller.signal);
    return () => controller.abort();
  }, [loadItems]);

  async function handleDownload(file: FileRecordItem) {
    if (!accessToken) return;
    try {
      const res = await getFileDownloadUrl(accessToken, file.id);
      const link = document.createElement("a");
      link.href = res.download_url;
      link.download = res.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to download file.");
    }
  }

  async function handleStarToggle(file: FileRecordItem) {
    if (!accessToken) return;
    try {
      const updated = await toggleFileStar(accessToken, file.id, !file.is_starred);
      setNotice(
        updated.is_starred
          ? `Starred "${updated.original_filename}".`
          : `Removed star from "${updated.original_filename}".`,
      );
      void loadItems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to update star.");
    }
  }

  async function handleTrash(file: FileRecordItem) {
    if (!accessToken) return;
    try {
      await moveFileToTrash(accessToken, file.id);
      setNotice(`Moved "${file.original_filename}" to Trash.`);
      void loadItems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to move file to Trash.");
    }
  }

  async function handleRestore(file: FileRecordItem) {
    if (!accessToken) return;
    try {
      await restoreTrashedFile(accessToken, file.id);
      setNotice(`Restored "${file.original_filename}" back to My Files.`);
      void loadItems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to restore file.");
    }
  }

  async function handlePermanentDelete(file: FileRecordItem) {
    if (!accessToken) return;
    try {
      await deleteFile(accessToken, file.id);
      setNotice(`Permanently deleted "${file.original_filename}".`);
      void loadItems();
      void reloadProfile();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to delete file.");
    }
  }

  const copy = MODE_COPY[mode];

  return (
    <div className="space-y-5">
      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      ) : null}

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>{copy.title}</CardTitle>
            <CardDescription>{copy.description}</CardDescription>
          </div>
          <Link to="/app/files">
            <Button size="sm" variant="outline">
              <FolderOpen className="h-3.5 w-3.5" />
              Browse All Files
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6">
              <LoadingState label={`Loading ${copy.title.toLowerCase()}...`} />
            </div>
          ) : files.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={
                  mode === "starred" ? (
                    <Star className="h-5 w-5" />
                  ) : mode === "trash" ? (
                    <Trash2 className="h-5 w-5" />
                  ) : (
                    <Clock className="h-5 w-5" />
                  )
                }
                title={copy.emptyTitle}
                description={copy.emptyDesc}
              />
            </div>
          ) : (
            <div className="divide-y divide-vault-border/30">
              {files.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-porcelain-100/60 dark:hover:bg-white/[0.035]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileTypeIcon extension={file.extension} category={file.category} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                          {file.original_filename}
                        </p>
                        {file.is_starred && mode !== "trash" ? (
                          <Badge variant="warning">Starred</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-vault-muted">
                        {formatBytes(file.size_bytes)} • {new Date(file.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {mode === "trash" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleRestore(file)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handlePermanentDelete(file)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete Permanently
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleStarToggle(file)}
                          aria-label={file.is_starred ? "Unstar file" : "Star file"}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${file.is_starred ? "fill-amber-400 text-amber-500" : ""}`}
                          />
                          {file.is_starred ? "Starred" : "Star"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setShareTarget(file)}
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Share
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void handleDownload(file)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleTrash(file)}
                          title="Move to Trash"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {accessToken ? (
        <CreateShareDialog
          open={shareTarget !== null}
          accessToken={accessToken}
          initialFile={shareTarget}
          onClose={() => setShareTarget(null)}
          onShareCreated={(created) => {
            setNotice(`Created share for "${created.share.resource_name}".`);
          }}
        />
      ) : null}
    </div>
  );
}
