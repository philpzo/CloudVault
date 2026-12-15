import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, Copy, Download, Eye, Link2, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/services/apiClient";
import { fetchUserFiles } from "@/services/fileService";
import { listFolders } from "@/services/folderService";
import { createShareLink } from "@/services/shareService";
import type {
  FileRecordItem,
  FolderSummary,
  ShareCreateResponseV2,
  SharePermissionMode,
} from "@/types/api";

interface CreateShareDialogProps {
  open: boolean;
  accessToken: string;
  initialFile?: FileRecordItem | null;
  initialFolder?: FolderSummary | null;
  onClose: () => void;
  onShareCreated: (created: ShareCreateResponseV2) => void;
}

const EXPIRY_OPTIONS = [
  { label: "15 minutes", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 1440 },
  { label: "7 days", minutes: 10080 },
  { label: "30 days", minutes: 43200 },
] as const;

export function CreateShareDialog({
  open,
  accessToken,
  initialFile = null,
  initialFolder = null,
  onClose,
  onShareCreated,
}: CreateShareDialogProps) {
  const [resourceType, setResourceType] = useState<"file" | "folder">("file");
  const [files, setFiles] = useState<FileRecordItem[]>([]);
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>("");
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [permissionMode, setPermissionMode] =
    useState<SharePermissionMode>("view_and_download");
  const [expiresInMinutes, setExpiresInMinutes] = useState<number>(1440);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<ShareCreateResponseV2 | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreatedShare(null);
    setCopied(false);
    setRecipientEmail("");
    setPermissionMode("view_and_download");
    setExpiresInMinutes(1440);

    if (initialFolder) {
      setResourceType("folder");
      setSelectedFolderId(initialFolder.id);
      setSelectedFileId("");
    } else if (initialFile) {
      setResourceType("file");
      setSelectedFileId(initialFile.id);
      setSelectedFolderId("");
    } else {
      setResourceType("file");
      fetchUserFiles(accessToken, { page: 1, page_size: 100 })
        .then((res) => {
          setFiles(res.items);
          setSelectedFileId(res.items[0]?.id ?? "");
        })
        .catch(() => setFiles([]));
      listFolders(accessToken, { include_all: true })
        .then((res) => {
          setFolders(res.items);
          setSelectedFolderId(res.items[0]?.id ?? "");
        })
        .catch(() => setFolders([]));
    }
  }, [open, accessToken, initialFile, initialFolder]);

  const fullShareUrl = createdShare
    ? `${window.location.origin}${createdShare.share_path}`
    : "";

  async function handleCopy() {
    if (!fullShareUrl) return;
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard permission denied. Copy the link manually below.");
    }
  }

  const hasTarget =
    resourceType === "folder" ? Boolean(selectedFolderId) : Boolean(selectedFileId);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!hasTarget) {
      setError(`Please select a ${resourceType} to share.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await createShareLink(accessToken, {
        file_id: resourceType === "file" ? selectedFileId : undefined,
        folder_id: resourceType === "folder" ? selectedFolderId : undefined,
        permission_mode: permissionMode,
        view_duration_minutes: permissionMode === "view_only" ? 15 : undefined,
        expires_in_minutes: expiresInMinutes,
        recipient_email: recipientEmail.trim() ? recipientEmail.trim() : undefined,
      });
      setCreatedShare(created);
      onShareCreated(created);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create share link.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={createdShare ? "Share Link Generated" : "Create Secure Share Link"}
      description={
        createdShare
          ? "Copy this link now. Raw share tokens are hashed and never stored in plaintext."
          : "Configure expiry and optional recipient email verification."
      }
      footer={
        createdShare ? (
          <Button size="sm" onClick={onClose}>
            Done
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              form="create-share-form"
              isLoading={submitting}
              disabled={!hasTarget}
            >
              <Link2 className="h-3.5 w-3.5" />
              Generate Link
            </Button>
          </div>
        )
      }
    >
      {createdShare ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            Active{" "}
            <span className="font-semibold">
              {createdShare.share.permission_mode === "view_only"
                ? "View Only (15-min)"
                : "View & Download"}
            </span>{" "}
            share created for{" "}
            <span className="font-semibold">
              {createdShare.share.resource_name || createdShare.share.filename}
            </span>
            .
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-navy-900">
              Shareable URL
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={fullShareUrl}
                aria-label="Generated share link"
                className="h-9 flex-1 rounded-lg border border-vault-border bg-porcelain-50 px-3 font-mono text-xs text-navy-900"
              />
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="space-y-1 rounded-lg border border-vault-border bg-porcelain-50 p-3 text-xs text-vault-muted">
            <p>
              Expires:{" "}
              <span className="font-medium text-navy-900">
                {new Date(createdShare.share.expires_at).toLocaleString()}
              </span>
            </p>
            {createdShare.share.recipient_email ? (
              <p>
                Restricted to:{" "}
                <span className="font-medium text-navy-900">
                  {createdShare.share.recipient_email}
                </span>
              </p>
            ) : (
              <p>Access: Anyone with the link until expired or revoked</p>
            )}
          </div>
        </div>
      ) : (
        <form id="create-share-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {initialFolder ? (
            <div className="rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2.5 text-xs">
              <span className="text-vault-muted">Target folder: </span>
              <span className="font-semibold text-navy-900">{initialFolder.name}</span>
            </div>
          ) : initialFile ? (
            <div className="rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2.5 text-xs">
              <span className="text-vault-muted">Target file: </span>
              <span className="font-semibold text-navy-900">
                {initialFile.original_filename}
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setResourceType("file")}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    resourceType === "file"
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50"
                  }`}
                >
                  Share File
                </button>
                <button
                  type="button"
                  onClick={() => setResourceType("folder")}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    resourceType === "folder"
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50"
                  }`}
                >
                  Share Folder
                </button>
              </div>

              {resourceType === "folder" ? (
                <div>
                  <label
                    htmlFor="share-folder-select"
                    className="mb-1.5 block text-xs font-medium text-navy-900"
                  >
                    Select Folder
                  </label>
                  <select
                    id="share-folder-select"
                    value={selectedFolderId}
                    onChange={(e) => setSelectedFolderId(e.target.value)}
                    disabled={submitting || folders.length === 0}
                    className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900"
                  >
                    {folders.length === 0 ? (
                      <option value="">No folders available</option>
                    ) : (
                      folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="share-file-select"
                    className="mb-1.5 block text-xs font-medium text-navy-900"
                  >
                    Select File
                  </label>
                  <select
                    id="share-file-select"
                    value={selectedFileId}
                    onChange={(e) => setSelectedFileId(e.target.value)}
                    disabled={submitting || files.length === 0}
                    className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900"
                  >
                    {files.length === 0 ? (
                      <option value="">No uploaded files available</option>
                    ) : (
                      files.map((file) => (
                        <option key={file.id} value={file.id}>
                          {file.original_filename}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-xs font-medium text-navy-900">Permission Mode</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPermissionMode("view_and_download")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  permissionMode === "view_and_download"
                    ? "border-electric-600 bg-electric-50/70 ring-1 ring-electric-600"
                    : "border-vault-border bg-white hover:bg-porcelain-50"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                  <Download className="h-3.5 w-3.5 text-electric-600" />
                  View and Download
                </span>
                <span className="text-[11px] text-vault-muted">
                  Preview and download original files cleanly.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPermissionMode("view_only")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  permissionMode === "view_only"
                    ? "border-amber-600 bg-amber-50/70 ring-1 ring-amber-600"
                    : "border-vault-border bg-white hover:bg-porcelain-50"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                  <Lock className="h-3.5 w-3.5 text-amber-600" />
                  View Only (15 min)
                </span>
                <span className="text-[11px] text-vault-muted">
                  Blocks downloads; watermarked 15m timer on first open.
                </span>
              </button>
            </div>
            {permissionMode === "view_only" ? (
              <p className="flex items-center gap-1.5 text-[11px] text-amber-800">
                <Eye className="h-3.5 w-3.5 shrink-0" />
                Downloads, printing, and forwarding are restricted. Each recipient&apos;s 15-minute window starts on first open.
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="share-expiry-select"
              className="mb-1.5 block text-xs font-medium text-navy-900"
            >
              Link Expiration
            </label>
            <select
              id="share-expiry-select"
              value={expiresInMinutes}
              onChange={(e) => setExpiresInMinutes(Number(e.target.value))}
              disabled={submitting}
              className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900"
            >
              {EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.minutes} value={opt.minutes}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Recipient email restriction (optional)"
            type="email"
            placeholder="recipient@company.com"
            hint="Leave blank for any bearer of the link, or restrict to one verified email."
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            disabled={submitting}
          />
        </form>
      )}
    </Dialog>
  );
}
