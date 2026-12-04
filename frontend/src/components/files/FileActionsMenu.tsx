import { useEffect, useRef, useState } from "react";
import {
  Download,
  FolderInput,
  Info,
  MoreVertical,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";
import type { FileRecordItem } from "@/types/api";

interface FileActionsMenuProps {
  file: FileRecordItem;
  onViewDetails: (file: FileRecordItem) => void;
  onDownload: (file: FileRecordItem) => void;
  onShare?: (file: FileRecordItem) => void;
  onRename: (file: FileRecordItem) => void;
  onMove: (file: FileRecordItem) => void;
  onDelete: (file: FileRecordItem) => void;
}

export function FileActionsMenu({
  file,
  onViewDetails,
  onDownload,
  onShare,
  onRename,
  onMove,
  onDelete,
}: FileActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  function runAction(fn: (target: FileRecordItem) => void) {
    setOpen(false);
    fn(file);
  }

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Actions for ${file.original_filename}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-navy-900"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-vault-border bg-white py-1 shadow-elevated"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onViewDetails)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900"
          >
            <Info className="h-3.5 w-3.5" />
            Details
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDownload)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
          {onShare ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAction(onShare)}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share Link
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onRename)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900"
          >
            <Pencil className="h-3.5 w-3.5" />
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onMove)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900"
          >
            <FolderInput className="h-3.5 w-3.5" />
            Move to Folder
          </button>
          <div className="my-1 border-t border-vault-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDelete)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}
