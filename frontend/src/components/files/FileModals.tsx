import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  ProcessingStatusBadge,
  ScanStatusBadge,
} from "@/components/files/FileStatusBadges";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { ApiError, getApiBaseUrl } from "@/services/apiClient";
import {
  deleteFile,
  fetchFileDetail,
  reprocessFile,
  updateFileMetadata,
} from "@/services/fileService";
import { listFolders } from "@/services/folderService";
import type { FileDetailItem, FileRecordItem, FolderSummary } from "@/types/api";
import { formatBytes } from "@/utils/format";

interface FileModalsProps {
  accessToken: string;
  detailTarget: FileRecordItem | null;
  renameTarget: FileRecordItem | null;
  moveTarget: FileRecordItem | null;
  deleteTarget: FileRecordItem | null;
  onCloseAll: () => void;
  onFileChanged: () => void;
  onFileDeleted: () => void;
}

export function FileModals({
  accessToken,
  detailTarget,
  renameTarget,
  moveTarget,
  deleteTarget,
  onCloseAll,
  onFileChanged,
  onFileDeleted,
}: FileModalsProps) {
  const [detailData, setDetailData] = useState<FileDetailItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  const [newName, setNewName] = useState("");
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    setModalError(null);
    if (detailTarget) {
      setDetailLoading(true);
      setThumbnailUrl(null);
      fetchFileDetail(accessToken, detailTarget.id)
        .then((res) => setDetailData(res))
        .catch((err) => {
          setModalError(err instanceof ApiError ? err.message : "Failed to load file details.");
        })
        .finally(() => setDetailLoading(false));
    } else {
      setDetailData(null);
      setThumbnailUrl(null);
    }
  }, [accessToken, detailTarget]);

  useEffect(() => {
    if (!detailData?.thumbnail_available || !accessToken) return;
    let revoked = false;
    let objectUrl: string | null = null;
    fetch(`${getApiBaseUrl()}/files/${detailData.id}/thumbnail`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!revoked && blob) {
          objectUrl = URL.createObjectURL(blob);
          setThumbnailUrl(objectUrl);
        }
      })
      .catch(() => undefined);

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [accessToken, detailData?.id, detailData?.thumbnail_available]);

  async function handleRetryProcessing() {
    if (!detailData) return;
    setReprocessing(true);
    setModalError(null);
    try {
      await reprocessFile(accessToken, detailData.id);
      const refreshed = await fetchFileDetail(accessToken, detailData.id);
      setDetailData(refreshed);
      onFileChanged();
    } catch (err) {
      setModalError(
        err instanceof ApiError ? err.message : "Failed to retry file processing.",
      );
    } finally {
      setReprocessing(false);
    }
  }

  useEffect(() => {
    setModalError(null);
    if (renameTarget) {
      setNewName(renameTarget.original_filename);
    }
  }, [renameTarget]);

  useEffect(() => {
    setModalError(null);
    if (moveTarget) {
      setSelectedFolderId(moveTarget.folder_id ?? "");
      listFolders(accessToken, { include_all: true })
        .then((res) => setFolders(res.items))
        .catch(() => setFolders([]));
    }
  }, [accessToken, moveTarget]);

  useEffect(() => {
    if (deleteTarget) setModalError(null);
  }, [deleteTarget]);

  async function handleRenameSubmit(event: FormEvent) {
    event.preventDefault();
    if (!renameTarget) return;
    if (!newName.trim()) {
      setModalError("Filename cannot be empty.");
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      await updateFileMetadata(accessToken, renameTarget.id, {
        name: newName.trim(),
      });
      onCloseAll();
      onFileChanged();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to rename file.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoveSubmit(event: FormEvent) {
    event.preventDefault();
    if (!moveTarget) return;
    setSubmitting(true);
    setModalError(null);
    try {
      await updateFileMetadata(accessToken, moveTarget.id, {
        folder_id: selectedFolderId === "" ? null : selectedFolderId,
      });
      onCloseAll();
      onFileChanged();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to move file.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setSubmitting(true);
    setModalError(null);
    try {
      await deleteFile(accessToken, deleteTarget.id);
      onCloseAll();
      onFileDeleted();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to delete file.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {/* File Detail Dialog */}
      <Dialog
        open={detailTarget !== null}
        onClose={onCloseAll}
        title="File Details"
        description={detailTarget?.original_filename}
        footer={
          <Button size="sm" onClick={onCloseAll}>
            Close
          </Button>
        }
      >
        {detailLoading ? (
          <LoadingState label="Loading file metadata..." rows={2} />
        ) : modalError ? (
          <div className="flex items-center gap-2 text-xs text-red-600">
            <AlertCircle className="h-4 w-4" />
            <span>{modalError}</span>
          </div>
        ) : detailData ? (
          <div className="space-y-3 text-xs">
            {thumbnailUrl ? (
              <div className="flex justify-center rounded-lg border border-vault-border bg-porcelain-50 p-2">
                <img
                  src={thumbnailUrl}
                  alt={`Thumbnail preview of ${detailData.original_filename}`}
                  className="max-h-36 rounded object-contain"
                />
              </div>
            ) : null}

            <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3">
              <span className="font-semibold text-navy-900 dark:text-slate-100">Storage Verification</span>
              <Badge variant={detailData.storage_exists ? "success" : "danger"}>
                {detailData.storage_exists ? "Verified in MinIO" : "Missing Object"}
              </Badge>
            </div>

            <div className="space-y-2 rounded-lg border border-vault-border bg-porcelain-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-navy-900 dark:text-slate-100">Async Processing</span>
                <ProcessingStatusBadge
                  status={detailData.processing_status}
                  attempts={detailData.processing_attempts}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-navy-900 dark:text-slate-100">Malware Scan</span>
                <ScanStatusBadge
                  scanStatus={detailData.scan_status}
                  fileStatus={detailData.status}
                />
              </div>
              {detailData.processing_error ? (
                <div className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
                  {detailData.processing_error}
                </div>
              ) : null}
              {detailData.status !== "quarantined" &&
              (detailData.processing_status === "failed" ||
                detailData.processing_status === "unavailable" ||
                detailData.scan_status === "unavailable" ||
                detailData.scan_status === "failed") ? (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-vault-muted">
                    Attempts: {detailData.processing_attempts ?? 0}
                    {detailData.last_task_id ? ` · Task ${detailData.last_task_id.slice(0, 8)}...` : ""}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRetryProcessing()}
                    isLoading={reprocessing}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Processing
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="space-y-2 rounded-lg border border-vault-border p-3">
              <div className="flex justify-between gap-2">
                <span className="text-vault-muted">Location</span>
                <span className="font-mono text-navy-900 dark:text-slate-100">
                  /{detailData.breadcrumbs.map((b) => b.name).join("/")}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-vault-muted">MIME Type</span>
                <span className="font-mono text-navy-900 dark:text-slate-100">{detailData.mime_type}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-vault-muted">Size</span>
                <span className="font-medium text-navy-900 dark:text-slate-100">
                  {formatBytes(detailData.size_bytes)}
                </span>
              </div>
              {detailData.image_width && detailData.image_height ? (
                <div className="flex justify-between gap-2">
                  <span className="text-vault-muted">Dimensions</span>
                  <span className="font-mono text-navy-900 dark:text-slate-100">
                    {detailData.image_width} x {detailData.image_height} px
                  </span>
                </div>
              ) : null}
              {detailData.sha256_checksum ? (
                <div className="flex justify-between gap-2">
                  <span className="text-vault-muted">SHA-256</span>
                  <span className="truncate font-mono text-navy-900 dark:text-slate-100">
                    {detailData.sha256_checksum}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <span className="text-vault-muted">Uploaded</span>
                <span className="text-navy-900 dark:text-slate-100">
                  {new Date(detailData.created_at).toLocaleString()}
                </span>
              </div>
              {detailData.etag ? (
                <div className="flex justify-between gap-2">
                  <span className="text-vault-muted">ETag</span>
                  <span className="truncate font-mono text-navy-900 dark:text-slate-100">{detailData.etag}</span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Rename File Dialog */}
      <Dialog
        open={renameTarget !== null}
        onClose={onCloseAll}
        title="Rename File"
        description="Update the display filename while keeping the verified file format."
        footer={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onCloseAll} disabled={submitting}>
              Cancel
            </Button>
            <Button size="sm" type="submit" form="rename-file-form" isLoading={submitting}>
              Save Name
            </Button>
          </div>
        }
      >
        <form id="rename-file-form" onSubmit={handleRenameSubmit} className="space-y-3">
          {modalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          ) : null}
          <Input
            label="New filename"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={submitting}
            autoFocus
          />
        </form>
      </Dialog>

      {/* Move File Dialog */}
      <Dialog
        open={moveTarget !== null}
        onClose={onCloseAll}
        title="Move File"
        description={`Select a destination folder for "${moveTarget?.original_filename ?? ""}".`}
        footer={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onCloseAll} disabled={submitting}>
              Cancel
            </Button>
            <Button size="sm" type="submit" form="move-file-form" isLoading={submitting}>
              Move File
            </Button>
          </div>
        }
      >
        <form id="move-file-form" onSubmit={handleMoveSubmit} className="space-y-3">
          {modalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          ) : null}
          <div>
            <label
              htmlFor="move-file-destination"
              className="mb-1.5 block text-xs font-medium text-navy-900 dark:text-slate-200"
            >
              Destination Folder
            </label>
            <select
              id="move-file-destination"
              value={selectedFolderId}
              onChange={(e) => setSelectedFolderId(e.target.value)}
              disabled={submitting}
              className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900 focus:border-electric-500 focus:outline-none focus:ring-2 focus:ring-electric-500/15 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Vault Root (/)</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Dialog>

      {/* Delete File Confirmation Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onClose={onCloseAll}
        title="Delete File"
        description="This permanently removes the object from MinIO storage and frees your quota."
        footer={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onCloseAll} disabled={submitting}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => void handleDeleteConfirm()}
              isLoading={submitting}
            >
              Delete Permanently
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {modalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          ) : null}
          <p className="text-sm text-vault-body">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-navy-900 dark:text-slate-100">
              {deleteTarget?.original_filename}
            </span>
            ?
          </p>
        </div>
      </Dialog>
    </>
  );
}
