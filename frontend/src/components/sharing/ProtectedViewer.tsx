import { useEffect, useState } from "react";
import {
  AlertCircle,
  Clock,
  Download,
  Eye,
  FileText,
  Lock,
  ShieldAlert,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { PreviewContentResponse } from "@/types/api";
import { formatBytes } from "@/utils/format";

interface ProtectedViewerProps {
  preview: PreviewContentResponse | null;
  mediaObjectUrl: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  allowDownload: boolean;
  onDownload?: () => void;
  onClose: () => void;
  onSessionExpired?: () => void;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ProtectedViewer({
  preview,
  mediaObjectUrl,
  isLoading,
  errorMessage,
  allowDownload,
  onDownload,
  onClose,
  onSessionExpired,
}: ProtectedViewerProps) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    preview?.remaining_seconds ?? null,
  );
  const [expiredLocally, setExpiredLocally] = useState(false);

  useEffect(() => {
    setExpiredLocally(false);
    if (preview?.view_expires_at) {
      const diff = Math.floor(
        (new Date(preview.view_expires_at).getTime() - Date.now()) / 1000,
      );
      setSecondsLeft(Math.max(0, diff));
      if (diff <= 0) {
        setExpiredLocally(true);
        onSessionExpired?.();
      }
    } else if (preview?.remaining_seconds !== undefined && preview?.remaining_seconds !== null) {
      setSecondsLeft(preview.remaining_seconds);
    } else {
      setSecondsLeft(null);
    }
  }, [onSessionExpired, preview]);

  useEffect(() => {
    if (secondsLeft === null || expiredLocally || !preview?.view_expires_at) return;
    const timer = window.setInterval(() => {
      const diff = Math.floor(
        (new Date(preview.view_expires_at!).getTime() - Date.now()) / 1000,
      );
      if (diff <= 0) {
        setSecondsLeft(0);
        setExpiredLocally(true);
        window.clearInterval(timer);
        onSessionExpired?.();
      } else {
        setSecondsLeft(diff);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiredLocally, onSessionExpired, preview?.view_expires_at, secondsLeft]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (preview?.permission_mode !== "view_only") return;
      if ((event.ctrlKey || event.metaKey) && ["s", "p", "c"].includes(event.key.toLowerCase())) {
        event.preventDefault();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [preview?.permission_mode]);

  const isViewOnly = preview?.permission_mode === "view_only" || !allowDownload;
  const isExpired =
    expiredLocally ||
    (errorMessage ? errorMessage.toLowerCase().includes("viewing session has expired") : false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 p-3 backdrop-blur-sm md:p-6 print:hidden"
      onContextMenu={(e) => {
        if (isViewOnly) e.preventDefault();
      }}
    >
      <div
        className={`flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-vault-border bg-white shadow-2xl dark:bg-slate-900 ${
          isViewOnly ? "select-none" : ""
        }`}
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-vault-border bg-porcelain-50 px-3.5 py-2.5 sm:gap-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white dark:bg-philpzo-burgundy sm:h-9 sm:w-9">
              {isViewOnly ? <Lock className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                  {preview?.filename ?? "Protected File Preview"}
                </h2>
                <Badge variant={isViewOnly ? "warning" : "accent"}>
                  {isViewOnly ? "View Only" : "View & Download"}
                </Badge>
                {preview ? (
                  <span className="text-xs text-vault-muted">
                    {formatBytes(preview.size_bytes)}
                  </span>
                ) : null}
              </div>
              {preview?.watermark_text ? (
                <p className="truncate text-[11px] text-vault-muted">
                  {preview.watermark_text}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isViewOnly && secondsLeft !== null ? (
              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  secondsLeft <= 120
                    ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
                    : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {isExpired ? "00:00" : `${formatCountdown(secondsLeft)} remaining`}
                </span>
              </div>
            ) : null}

            {!isViewOnly && allowDownload && onDownload ? (
              <Button size="sm" onClick={onDownload}>
                <Download className="h-3.5 w-3.5" />
                Download Original
              </Button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close protected viewer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vault-border bg-white text-vault-muted hover:text-navy-900 dark:bg-slate-900 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewer Surface */}
        <div className="relative flex-1 overflow-auto bg-porcelain-100 p-3 sm:p-4 md:p-6">
          {isLoading ? (
            <div className="mx-auto max-w-4xl space-y-4 rounded-xl border border-vault-border bg-white p-6 shadow-sm dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div className="h-4 w-48 animate-pulse rounded bg-porcelain-200" />
                <div className="h-4 w-24 animate-pulse rounded bg-porcelain-200" />
              </div>
              <div className="h-[340px] w-full animate-pulse rounded-lg bg-porcelain-200" />
              <p className="text-center text-xs text-vault-muted">
                Loading protected preview...
              </p>
            </div>
          ) : isExpired ? (
            <div className="mx-auto flex max-w-md flex-col items-center rounded-xl border border-amber-200 bg-white p-6 text-center shadow-sm dark:border-amber-500/30 dark:bg-slate-900 sm:p-8">
              <Clock className="h-10 w-10 text-amber-600" />
              <h3 className="mt-3 text-base font-semibold text-navy-900 dark:text-slate-100">
                This viewing session has expired.
              </h3>
              <p className="mt-1.5 text-sm text-vault-muted">
                Your protected viewing window has ended on the server. Request a new share link from the file owner if you still need access.
              </p>
              <Button size="sm" variant="outline" className="mt-5" onClick={onClose}>
                Close Viewer
              </Button>
            </div>
          ) : errorMessage ? (
            <div className="mx-auto flex max-w-md flex-col items-center rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm dark:border-red-500/30 dark:bg-slate-900 sm:p-8">
              <AlertCircle className="h-10 w-10 text-red-600" />
              <h3 className="mt-3 text-base font-semibold text-navy-900 dark:text-slate-100">
                Preview Unavailable
              </h3>
              <p className="mt-1.5 text-sm text-vault-muted">{errorMessage}</p>
            </div>
          ) : preview ? (
            <div className="relative mx-auto min-h-[260px] max-w-4xl overflow-hidden rounded-xl border border-vault-border bg-white shadow-sm dark:bg-slate-900 sm:min-h-[340px]">
              {/* Recipient Watermark Overlay for non-image formats */}
              {preview.kind !== "image" && preview.watermark_text ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 overflow-hidden opacity-20"
                >
                  <div className="grid h-full w-full -rotate-12 grid-cols-2 place-items-center gap-12 p-8">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="whitespace-nowrap font-mono text-xs font-semibold text-navy-900 dark:text-slate-200"
                      >
                        {preview.watermark_text}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {preview.kind === "image" && mediaObjectUrl ? (
                <div className="flex items-center justify-center bg-navy-950/5 p-4">
                  <img
                    src={mediaObjectUrl}
                    alt={preview.filename}
                    draggable={false}
                    className="max-h-[68vh] w-auto rounded object-contain"
                  />
                </div>
              ) : preview.kind === "pdf" && mediaObjectUrl ? (
                <iframe
                  title={preview.filename}
                  src={`${mediaObjectUrl}#toolbar=0&navpanes=0`}
                  className="h-[68vh] w-full border-0"
                />
              ) : preview.kind === "video" && mediaObjectUrl ? (
                <div className="flex items-center justify-center bg-black p-2">
                  <video
                    src={mediaObjectUrl}
                    controls
                    controlsList={isViewOnly ? "nodownload noplaybackrate" : undefined}
                    disablePictureInPicture={isViewOnly}
                    onContextMenu={(e) => {
                      if (isViewOnly) e.preventDefault();
                    }}
                    className="max-h-[68vh] w-full"
                  />
                </div>
              ) : preview.kind === "text" ? (
                <pre className="max-h-[65dvh] overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-navy-900 dark:text-slate-100 sm:p-6">
                  {preview.text_content ?? ""}
                </pre>
              ) : (preview.kind === "document" || preview.kind === "presentation") &&
                preview.sections ? (
                <div className="space-y-4 p-4 sm:p-6">
                  {preview.sections.map((section, idx) => (
                    <div
                      key={`${section.title}-${idx}`}
                      className="rounded-lg border border-vault-border bg-porcelain-50/70 p-4"
                    >
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-electric-700 dark:text-blue-400">
                        {section.title}
                      </h4>
                      <div className="space-y-1.5 text-sm leading-relaxed text-navy-900 dark:text-slate-100">
                        {(section.items ?? []).map((line, lineIdx) => (
                          <p key={lineIdx}>{line}</p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : preview.kind === "spreadsheet" && preview.sections ? (
                <div className="space-y-5 p-4 sm:p-6">
                  {preview.sections.map((sheet, idx) => (
                    <div key={`${sheet.title}-${idx}`} className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-electric-700 dark:text-blue-400">
                        {sheet.title}
                      </h4>
                      <div className="overflow-x-auto rounded-lg border border-vault-border">
                        <table className="w-full text-left text-xs">
                          <tbody className="divide-y divide-vault-border">
                            {(sheet.rows ?? []).map((row, rowIdx) => (
                              <tr
                                key={rowIdx}
                                className={
                                  rowIdx === 0
                                    ? "bg-porcelain-50 font-semibold text-navy-900 dark:text-slate-100"
                                    : "bg-white text-vault-body dark:bg-slate-900"
                                }
                              >
                                {row.map((cell, cellIdx) => (
                                  <td key={cellIdx} className="border-r border-vault-border/60 px-3 py-1.5 last:border-r-0">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
                  <FileText className="h-10 w-10 text-vault-muted" />
                  <h3 className="mt-3 text-sm font-semibold text-navy-900 dark:text-slate-100">
                    Protected Preview Not Supported for This Format
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-vault-muted">
                    {preview.unsupported_reason ??
                      "This format cannot be rendered inside the protected browser viewer."}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer Security Disclosure */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vault-border bg-porcelain-50 px-5 py-2.5 text-[11px] text-vault-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            {isViewOnly
              ? "View Only mode blocks downloads, printing, and forwarding. Note: browser controls cannot prevent OS screenshots or external cameras."
              : "Authorized View & Download preview."}
          </span>
          {preview ? (
            <span className="font-mono text-vault-muted">{preview.mime_type}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
