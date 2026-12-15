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
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>Private Object Upload</CardTitle>
          <CardDescription>
            Direct browser-to-MinIO presigned upload with server-side size, quota, and signature checks
          </CardDescription>
        </div>
        <Badge variant="accent">Private Bucket</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {bannerNotice ? (
          <div
            role="status"
            className={cn(
              "flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs",
              bannerNotice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700",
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
              className="rounded p-0.5 hover:bg-black/5"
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
            "flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
            isDragging
              ? "border-electric-500 bg-electric-50/70"
              : "border-slate-300 bg-porcelain-50/70 hover:border-slate-400",
          )}
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-vault-border bg-white text-navy-900 shadow-subtle dark:bg-slate-900 dark:text-slate-100">
            <FileUp className="h-5 w-5 text-electric-600 dark:text-blue-400" />
          </div>
          <p className="text-sm font-semibold text-navy-900 dark:text-slate-100">
            Drag and drop files here, or browse from your device
          </p>
          <p className="mt-1 text-xs text-vault-muted">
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
              <p className="text-xs font-semibold text-navy-900 dark:text-slate-100">
                Upload Activity ({queue.length})
              </p>
              <button
                type="button"
                onClick={clearFinished}
                className="text-xs font-medium text-vault-muted hover:text-navy-900 dark:hover:text-slate-100"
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
                    className="rounded-lg border border-vault-border bg-white p-3 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-navy-900 dark:text-slate-100">
                          {item.filename}
                        </p>
                        <p className="text-[11px] text-vault-muted">
                          {formatBytes(item.sizeBytes)}
                          {item.message ? ` • ${item.message}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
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
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-vault-muted hover:bg-porcelain-100 hover:text-red-600"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isActive ? (
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-porcelain-200">
                        <div
                          className="h-full bg-electric-500 transition-all duration-150"
                          style={{ width: `${item.progress}%` }}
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
