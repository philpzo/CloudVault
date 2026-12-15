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

const OPTIONAL_DOWNLOAD_EXPIRY = [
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
  const [useOptionalExpiry, setUseOptionalExpiry] = useState(false);
  const [optionalExpiryMinutes, setOptionalExpiryMinutes] = useState<number>(10080);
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
    setUseOptionalExpiry(false);
    setOptionalExpiryMinutes(10080);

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
    const cleanEmail = recipientEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid verified recipient email address.");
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
        expires_in_minutes:
          permissionMode === "view_and_download" && useOptionalExpiry
            ? optionalExpiryMinutes
            : undefined,
        recipient_email: cleanEmail,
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
      title={createdShare ? "Secure Share Ready" : "Share File or Folder"}
      description={
        createdShare
          ? "This share appears automatically in the recipient's Shared With Me workspace once signed in."
          : "Verify recipient email identity and choose View Only or View & Download permissions."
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
              Create Share
            </Button>
          </div>
        )
      }
    >
      {createdShare ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <span className="font-semibold">
              {createdShare.share.permission_mode === "view_only"
                ? "View Only (15-min timer on first open)"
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
              Shareable Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={fullShareUrl}
                aria-label="Generated share link"
                className="h-9 flex-1 rounded-lg border border-vault-border bg-porcelain-50 px-3 font-mono text-xs text-navy-900 dark:text-slate-100"
              />
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="space-y-1 rounded-lg border border-vault-border bg-porcelain-50 p-3 text-xs text-vault-muted">
            <p>
              Authorized Recipient:{" "}
              <span className="font-medium text-navy-900 dark:text-slate-100">
                {createdShare.share.recipient_email}
              </span>
            </p>
            <p>
              Expiry Policy:{" "}
              <span className="font-medium text-navy-900 dark:text-slate-100">
                {createdShare.share.permission_mode === "view_only"
                  ? "15 minutes per recipient starting on their first open"
                  : useOptionalExpiry
                    ? `Expires ${new Date(createdShare.share.expires_at).toLocaleString()}`
                    : "Active until revoked by you"}
              </span>
            </p>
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
              <span className="text-vault-muted">Sharing Folder: </span>
              <span className="font-semibold text-navy-900 dark:text-slate-100">{initialFolder.name}</span>
            </div>
          ) : initialFile ? (
            <div className="rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2.5 text-xs">
              <span className="text-vault-muted">Sharing File: </span>
              <span className="font-semibold text-navy-900 dark:text-slate-100">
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
                      ? "border-navy-900 bg-navy-900 text-white dark:border-electric-500 dark:bg-electric-600"
                      : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                  }`}
                >
                  Share File
                </button>
                <button
                  type="button"
                  onClick={() => setResourceType("folder")}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    resourceType === "folder"
                      ? "border-navy-900 bg-navy-900 text-white dark:border-electric-500 dark:bg-electric-600"
                      : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                  }`}
                >
                  Share Folder
                </button>
              </div>

              {resourceType === "folder" ? (
                <div>
                  <label
                    htmlFor="share-folder-select"
                    className="mb-1.5 block text-xs font-medium text-navy-900 dark:text-slate-200"
                  >
                    Select Folder
                  </label>
                  <select
                    id="share-folder-select"
                    value={selectedFolderId}
                    onChange={(e) => setSelectedFolderId(e.target.value)}
                    disabled={submitting || folders.length === 0}
                    className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900 dark:bg-slate-900 dark:text-slate-100"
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
                    className="mb-1.5 block text-xs font-medium text-navy-900 dark:text-slate-200"
                  >
                    Select File
                  </label>
                  <select
                    id="share-file-select"
                    value={selectedFileId}
                    onChange={(e) => setSelectedFileId(e.target.value)}
                    disabled={submitting || files.length === 0}
                    className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900 dark:bg-slate-900 dark:text-slate-100"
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

          <Input
            label="Recipient Email Address"
            type="email"
            required
            placeholder="recipient@company.com"
            hint="Verified recipient sign-in is required for both permission modes."
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            disabled={submitting}
          />

          <div className="space-y-2">
            <span className="block text-xs font-medium text-navy-900 dark:text-slate-200">Permission Mode</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPermissionMode("view_and_download")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  permissionMode === "view_and_download"
                    ? "border-electric-600 bg-electric-50/70 ring-1 ring-electric-600 dark:bg-electric-500/15"
                    : "border-vault-border bg-white hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 dark:text-slate-100">
                  <Download className="h-3.5 w-3.5 text-electric-600 dark:text-blue-400" />
                  View &amp; Download
                </span>
                <span className="text-[11px] text-vault-muted">
                  Preview and download original files cleanly until revoked.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPermissionMode("view_only")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  permissionMode === "view_only"
                    ? "border-philpzo-burgundy bg-philpzo-ivory-light ring-1 ring-philpzo-burgundy dark:border-philpzo-gold dark:ring-philpzo-gold"
                    : "border-vault-border bg-white hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 dark:text-slate-100">
                  <Lock className="h-3.5 w-3.5 text-philpzo-burgundy dark:text-philpzo-gold" />
                  View Only (15-Min Session)
                </span>
                <span className="text-[11px] text-vault-muted">
                  No downloads. Watermarked 15-min timer starts on each recipient&apos;s first open.
                </span>
              </button>
            </div>

            {permissionMode === "view_only" ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  View Only stays valid for 15 minutes per recipient starting when they first open the file. Downloads, printing, and reuse after expiry are blocked automatically.
                </span>
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2.5 text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-navy-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={useOptionalExpiry}
                    onChange={(e) => setUseOptionalExpiry(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-vault-border"
                  />
                  <span>Set an optional auto-expiration date (otherwise active until revoked)</span>
                </label>
                {useOptionalExpiry ? (
                  <select
                    aria-label="Optional expiration duration"
                    value={optionalExpiryMinutes}
                    onChange={(e) => setOptionalExpiryMinutes(Number(e.target.value))}
                    className="h-8 w-full rounded-md border border-vault-border bg-white px-2.5 text-xs text-navy-900"
                  >
                    {OPTIONAL_DOWNLOAD_EXPIRY.map((opt) => (
                      <option key={opt.minutes} value={opt.minutes}>
                        Expires after {opt.label}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            )}
          </div>
        </form>
      )}
    </Dialog>
  );
}
