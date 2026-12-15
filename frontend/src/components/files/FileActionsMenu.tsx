import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = 176; // w-44
      const estimatedHeight = onShare ? 228 : 196;
      const viewportWidth = window.innerWidth || 1024;
      const viewportHeight = window.innerHeight || 768;

      const openUpward =
        rect.bottom + estimatedHeight + 12 > viewportHeight && rect.top > estimatedHeight;
      const top = openUpward
        ? Math.max(8, rect.top - estimatedHeight - 4)
        : Math.min(viewportHeight - 16, rect.bottom + 4);
      const rawLeft = rect.right - menuWidth;
      const left = Math.max(8, Math.min(viewportWidth - menuWidth - 8, rawLeft));
      setCoords({ top, left });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, onShare]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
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

  const menuContent = open ? (
    <div
      ref={menuRef}
      role="menu"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      className="fixed z-50 w-44 rounded-lg border border-vault-border bg-white py-1 shadow-elevated dark:bg-slate-900"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onViewDetails)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900 dark:hover:text-slate-100"
      >
        <Info className="h-3.5 w-3.5" />
        Details
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onDownload)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900 dark:hover:text-slate-100"
      >
        <Download className="h-3.5 w-3.5" />
        Download
      </button>
      {onShare ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(onShare)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900 dark:hover:text-slate-100"
        >
          <Share2 className="h-3.5 w-3.5" />
          Share Link
        </button>
      ) : null}
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onRename)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900 dark:hover:text-slate-100"
      >
        <Pencil className="h-3.5 w-3.5" />
        Rename
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onMove)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-vault-body hover:bg-porcelain-50 hover:text-navy-900 dark:hover:text-slate-100"
      >
        <FolderInput className="h-3.5 w-3.5" />
        Move to Folder
      </button>
      <div className="my-1 border-t border-vault-border" />
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onDelete)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete
      </button>
    </div>
  ) : null;

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Actions for ${file.original_filename}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {menuContent && typeof document !== "undefined"
        ? createPortal(menuContent, document.body)
        : menuContent}
    </div>
  );
}
