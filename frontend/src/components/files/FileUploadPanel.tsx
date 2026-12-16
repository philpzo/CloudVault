import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ApiError } from "@/services/apiClient";
import {
  abortFileUpload,
  completeFileUpload,
  requestUploadUrl,
  uploadFileToPresignedUrl,
} from "@/services/fileService";
import type { FileRecordItem } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatBytes } from "@/utils/format";

type QueueStatus =
  | "requesting"
  | "uploading"
  | "verifying"
  | "completed"
  | "cancelled"
  | "failed";

interface UploadQueueItem {
  localId: string;
  fileId?: string;
  filename: string;
  sizeBytes: number;
  progress: number;
  status: QueueStatus;
  message?: string;
}

interface FileUploadPanelProps {
  accessToken: string;
  folderId?: string | null;
  onUploadCompleted: (record: FileRecordItem) => void;
}

const EXTENSION_MIME_FALLBACK: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".zip": "application/zip",
};

const ACCEPTED_EXTENSIONS = Object.keys(EXTENSION_MIME_FALLBACK).join(",");

function inferMimeType(file: File): string {
  if (file.type && file.type.trim().length > 0) {
    return file.type;
  }
  const dot = file.name.lastIndexOf(".");
  if (dot >= 0) {
    const ext = file.name.slice(dot).toLowerCase();
    if (EXTENSION_MIME_FALLBACK[ext]) {
      return EXTENSION_MIME_FALLBACK[ext];
    }
  }
  return "application/octet-stream";
}

export function FileUploadPanel({
  accessToken,
  folderId = null,
  onUploadCompleted,
}: FileUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [bannerNotice, setBannerNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  function updateItem(localId: string, patch: Partial<UploadQueueItem>) {
    setQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
    );
  }

  async function processFile(file: File) {
    const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    controllersRef.current.set(localId, controller);

    setQueue((prev) => [
      {
        localId,
        filename: file.name,
        sizeBytes: file.size,
        progress: 0,
        status: "requesting",
      },
      ...prev,
    ]);

    let pendingFileId: string | undefined;

    try {
      const contentType = inferMimeType(file);
      const init = await requestUploadUrl(accessToken, {
        filename: file.name,
        content_type: contentType,
        size_bytes: file.size,
        folder_id: folderId,
      });

      pendingFileId = init.file_id;
      updateItem(localId, {
        fileId: init.file_id,
        status: "uploading",
        progress: 5,
      });

      await uploadFileToPresignedUrl(init.upload_url, file, init.required_headers, {
        signal: controller.signal,
        onProgress: (pct) => {
          updateItem(localId, { progress: pct });
        },
      });

      updateItem(localId, {
        status: "verifying",
        progress: 100,
      });

      const completed = await completeFileUpload(accessToken, init.file_id);
      updateItem(localId, {
        status: "completed",
        progress: 100,
        message: "Verified and stored in private MinIO bucket.",
      });
      setBannerNotice({
        type: "success",
        text: `"${completed.original_filename}" uploaded and verified cleanly.`,
      });
      onUploadCompleted(completed);
    } catch (error) {
      const isCancelled =
        error instanceof DOMException && error.name === "AbortError";

      if (pendingFileId) {
        try {
          await abortFileUpload(accessToken, pendingFileId);
        } catch {
          // Best-effort server-side cleanup of aborted/failed pending upload
        }
      }

      if (isCancelled) {
        updateItem(localId, {
          status: "cancelled",
          message: "Upload cancelled and temporary state cleaned up.",
        });
      } else {
        const message =
          error instanceof ApiError || error instanceof Error
            ? error.message
            : "Upload failed.";
        updateItem(localId, {
          status: "failed",
          message,
        });
        setBannerNotice({
          type: "error",
          text: `${file.name}: ${message}`,
        });
      }
    } finally {
      controllersRef.current.delete(localId);
    }
  }

  function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBannerNotice(null);
    for (const file of Array.from(files)) {
      void processFile(file);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleFilesSelected(event.target.files);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    handleFilesSelected(event.dataTransfer.files);
  }

  function handleCancel(localId: string) {
    const controller = controllersRef.current.get(localId);
    controller?.abort();
  }

  function clearFinished() {
    setQueue((prev) =>
      prev.filter(
        (item) =>
          item.status === "requesting" ||
          item.status === "uploading" ||
          item.status === "verifying",
      ),
    );
  }

  return (
    <Card className="overflow-hidden border-vault-border/90">
      <CardHeader className="flex-row items-center justify-between space-y-0 bg-philpzo-ivory-light/60 dark:bg-porcelain-100/50">
        <div>
          <CardTitle className="font-serif text-lg tracking-tight">Private Object Upload</CardTitle>
          <CardDescription>
            Direct browser-to-MinIO presigned upload with server-side size, quota, and signature checks
          </CardDescription>
        </div>
        <Badge
          variant="accent"
          className="border-philpzo-burgundy/25 bg-philpzo-burgundy/10 text-philpzo-burgundy dark:border-philpzo-gold/30 dark:bg-philpzo-gold/15 dark:text-philpzo-gold"
        >
          Private Bucket
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">
        {bannerNotice ? (
          <div
            role="status"
            className={cn(
              "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs",
              bannerNotice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200",
            )}
          >
            <span className="inline-flex items-center gap-2">
              {bannerNotice.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{bannerNotice.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          data-testid="file-dropzone"
          className={cn(
            "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-all duration-200",
            isDragging
              ? "border-philpzo-burgundy bg-philpzo-ivory/85 shadow-elevated ring-2 ring-philpzo-burgundy/20 dark:border-philpzo-gold dark:bg-philpzo-gold/10 dark:ring-philpzo-gold/25"
              : "border-vault-border bg-philpzo-ivory-light/60 hover:border-philpzo-burgundy/50 hover:bg-philpzo-ivory-light dark:bg-porcelain-100/40 dark:hover:border-philpzo-gold/50 dark:hover:bg-porcelain-100/70",
          )}
        >
          <div
            className={cn(
              "mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border shadow-subtle transition-transform duration-200",
              isDragging
                ? "scale-105 border-philpzo-burgundy/40 bg-philpzo-burgundy text-white dark:border-philpzo-gold/50 dark:bg-philpzo-gold dark:text-[#181316]"
                : "border-vault-border bg-white text-philpzo-burgundy dark:bg-porcelain-200 dark:text-philpzo-gold",
            )}
          >
            <FileUp className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-vault-ink">
            {isDragging
              ? "Release to encrypt & upload into your vault"
              : "Drag and drop files here, or browse from your device"}
          </p>
          <p className="mt-1 max-w-md text-xs text-vault-muted">
            Supported: PDF, DOC, DOCX, XLSX, TXT, CSV, JSON, PNG, JPG, WEBP, ZIP (max 50 MB)
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS}
            onChange={handleInputChange}
            aria-label="Choose files to upload"
            className="sr-only"
          />
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="mt-4"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Select Files
          </Button>
        </div>

        {queue.length > 0 ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-vault-muted">
                Upload Activity ({queue.length})
              </p>
              <button
                type="button"
                onClick={clearFinished}
                className="text-xs font-medium text-vault-muted transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
              >
                Clear finished
              </button>
            </div>

            <div className="space-y-2">
              {queue.map((item) => {
                const isActive =
                  item.status === "requesting" ||
                  item.status === "uploading" ||
                  item.status === "verifying";

                return (
                  <div
                    key={item.localId}
                    className="rounded-xl border border-vault-border bg-white p-3.5 shadow-subtle transition-colors dark:bg-porcelain-100"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-vault-ink">
                          {item.filename}
                        </p>
                        <p className="mt-0.5 text-[11px] text-vault-muted">
                          {formatBytes(item.sizeBytes)}
                          {item.message ? ` • ${item.message}` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          variant={
                            item.status === "completed"
                              ? "success"
                              : item.status === "failed"
                                ? "danger"
                                : item.status === "cancelled"
                                  ? "warning"
                                  : "accent"
                          }
                        >
                          {item.status === "requesting"
                            ? "Authorizing"
                            : item.status === "uploading"
                              ? `${item.progress}%`
                              : item.status === "verifying"
                                ? "Verifying"
                                : item.status === "completed"
                                  ? "Uploaded"
                                  : item.status === "cancelled"
                                    ? "Cancelled"
                                    : "Failed"}
                        </Badge>

                        {item.status === "uploading" || item.status === "requesting" ? (
                          <button
                            type="button"
                            onClick={() => handleCancel(item.localId)}
                            aria-label={`Cancel upload of ${item.filename}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-vault-muted transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isActive ? (
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-porcelain-200 dark:bg-porcelain-200/60">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-philpzo-burgundy via-philpzo-burgundy to-philpzo-gold transition-all duration-200 ease-out dark:from-philpzo-gold dark:to-amber-300"
                          style={{ width: `${Math.max(4, item.progress)}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
