import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/utils/cn";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: DialogProps) {
  React.useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloudvault-dialog-title"
    >
      <div
        className="fixed inset-0 bg-navy-950/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={cn(
          "relative z-10 w-full max-w-md rounded-xl border border-vault-border bg-white shadow-elevated",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-vault-border px-5 py-4">
          <div>
            <h2
              id="cloudvault-dialog-title"
              className="text-base font-semibold text-navy-900"
            >
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-xs text-vault-muted">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-navy-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4 text-sm text-vault-body">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-vault-border bg-porcelain-50 px-5 py-3 rounded-b-xl">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
