import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/services/apiClient";
import { fetchUserFiles } from "@/services/fileService";
import { createShareLink } from "@/services/shareService";
import type { CreateShareResponse, FileRecordItem } from "@/types/api";

interface CreateShareDialogProps {
  open: boolean;
  accessToken: string;
  initialFile?: FileRecordItem | null;
  onClose: () => void;
  onShareCreated: (created: CreateShareResponse) => void;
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
  onClose,
  onShareCreated,
}: CreateShareDialogProps) {
  const [files, setFiles] = useState<FileRecordItem[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>("");
  const [expiresInMinutes, setExpiresInMinutes] = useState<number>(1440);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<CreateShareResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreatedShare(null);
    setCopied(false);
    setRecipientEmail("");
    setExpiresInMinutes(1440);

    if (initialFile) {
      setSelectedFileId(initialFile.id);
    } else {
      fetchUserFiles(accessToken, { page: 1, page_size: 100 })
        .then((res) => {
          setFiles(res.items);
          setSelectedFileId(res.items[0]?.id ?? "");
        })
        .catch(() => setFiles([]));
    }
  }, [open, accessToken, initialFile]);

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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedFileId) {
      setError("Please select a file to share.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await createShareLink(accessToken, {
        file_id: selectedFileId,
        expires_in_minutes: expiresInMinutes,
        recipient_email: recipientEmail.trim() ? recipientEmail.trim() : null,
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
              disabled={!selectedFileId}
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
            Active share link created for{" "}
            <span className="font-semibold">{createdShare.share.filename}</span>.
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

          {initialFile ? (
            <div className="rounded-lg border border-vault-border bg-porcelain-50 px-3 py-2.5 text-xs">
              <span className="text-vault-muted">Target file: </span>
              <span className="font-semibold text-navy-900">
                {initialFile.original_filename}
              </span>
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
