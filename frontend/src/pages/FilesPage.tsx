import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
} from "lucide-react";
import { FileActionsMenu } from "@/components/files/FileActionsMenu";
import { FileModals } from "@/components/files/FileModals";
import {
  ProcessingStatusBadge,
  ScanStatusBadge,
} from "@/components/files/FileStatusBadges";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { FileUploadPanel } from "@/components/files/FileUploadPanel";
import { CreateShareDialog } from "@/components/sharing/CreateShareDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import {
  fetchUserFiles,
  getFileDownloadUrl,
  reprocessFile,
} from "@/services/fileService";
import type { FileRecordItem } from "@/types/api";
import type { FileCategory, ViewMode } from "@/types/ui";
import { cn } from "@/utils/cn";
import { formatBytes } from "@/utils/format";

const CATEGORIES: { value: FileCategory; label: string }[] = [
  { value: "all", label: "All Files" },
  { value: "documents", label: "Documents" },
  { value: "images", label: "Images" },
  { value: "archives", label: "Archives" },
  { value: "code", label: "Code & Policy" },
];

const PAGE_SIZE = 12;

export function FilesPage() {
  const { accessToken, reloadProfile } = useAuth();
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";

  const [files, setFiles] = useState<FileRecordItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState<FileCategory>("all");
  const [sortBy, setSortBy] = useState<"date" | "name" | "size">("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [detailTarget, setDetailTarget] = useState<FileRecordItem | null>(null);
  const [shareTarget, setShareTarget] = useState<FileRecordItem | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileRecordItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<FileRecordItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileRecordItem | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setLoadError(null);
      try {
        const response = await fetchUserFiles(
          accessToken,
          {
            page,
            page_size: PAGE_SIZE,
            search: searchQuery,
            file_type: selectedCategory,
            sort_by: sortBy,
            sort_order: sortOrder,
          },
          signal,
        );
        if (!signal?.aborted) {
          setFiles(response.items);
          setTotal(response.total);
          setTotalPages(response.total_pages);
        }
      } catch (error) {
        if (signal?.aborted) return;
        setLoadError(
          error instanceof ApiError ? error.message : "Failed to load files.",
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken, page, searchQuery, selectedCategory, sortBy, sortOrder],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFiles(controller.signal);
    return () => controller.abort();
  }, [loadFiles]);

  useEffect(() => {
    const paramSearch = searchParams.get("search") ?? "";
    setSearchQuery((prev) => (prev !== paramSearch ? paramSearch : prev));
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    if (!accessToken) return;
    const hasActiveJobs = files.some(
      (f) =>
        f.processing_status === "queued" ||
        f.processing_status === "processing" ||
        f.scan_status === "pending" ||
        f.scan_status === "scanning",
    );
    if (!hasActiveJobs) return;
    const timer = window.setTimeout(() => {
      void loadFiles();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [accessToken, files, loadFiles]);

  async function handleRetryFile(file: FileRecordItem) {
    if (!accessToken) return;
    setRetryingId(file.id);
    setLoadError(null);
    setActionNotice(null);
    try {
      const updated = await reprocessFile(accessToken, file.id);
      setActionNotice(
        `Updated background processing for "${updated.original_filename}" (${updated.processing_status}).`,
      );
      await loadFiles();
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error.message : "Failed to retry background processing.",
      );
    } finally {
      setRetryingId(null);
    }
  }

  async function handleDownload(file: FileRecordItem) {
    if (!accessToken) return;
    setActionNotice(null);
    setLoadError(null);
    try {
      const res = await getFileDownloadUrl(accessToken, file.id);
      const link = document.createElement("a");
      link.href = res.download_url;
      link.download = res.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setActionNotice(`Issued signed download link for "${res.filename}".`);
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error.message : "Failed to generate download URL.",
      );
    }
  }

  return (
    <div className="space-y-5">
      {accessToken ? (
        <FileUploadPanel
          accessToken={accessToken}
          onUploadCompleted={() => {
            setPage(1);
            void loadFiles();
            void reloadProfile();
          }}
        />
      ) : null}

      {/* File Toolbar */}
      <Card className="border-vault-border/90">
        <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="w-full lg:max-w-sm">
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search files by filename..."
                aria-label="Search files"
                leadingIcon={<Search className="h-4 w-4" />}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5">
                <label htmlFor="files-sort-by" className="sr-only">
                  Sort by
                </label>
                <select
                  id="files-sort-by"
                  aria-label="Sort files by"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as "date" | "name" | "size");
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-vault-border bg-white px-2.5 text-xs font-medium text-vault-ink transition-colors focus:border-philpzo-burgundy focus:outline-none dark:bg-porcelain-100 dark:focus:border-philpzo-gold"
                >
                  <option value="date">Sort: Date</option>
                  <option value="name">Sort: Name</option>
                  <option value="size">Sort: Size</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Toggle sort order"
                  onClick={() => {
                    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
                    setPage(1);
                  }}
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  {sortOrder.toUpperCase()}
                </Button>
              </div>

              <div
                role="group"
                aria-label="Display layout"
                className="inline-flex rounded-lg border border-vault-border bg-porcelain-100/80 p-0.5 dark:bg-porcelain-200/70"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all",
                    viewMode === "grid"
                      ? "bg-white text-philpzo-burgundy shadow-subtle dark:bg-porcelain-100 dark:text-philpzo-gold"
                      : "text-vault-muted hover:text-vault-ink",
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all",
                    viewMode === "list"
                      ? "bg-white text-philpzo-burgundy shadow-subtle dark:bg-porcelain-100 dark:text-philpzo-gold"
                      : "text-vault-muted hover:text-vault-ink",
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => void loadFiles()}
                isLoading={isLoading}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vault-border/70 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-vault-muted">Category:</span>
              {CATEGORIES.map((category) => {
                const isActive = selectedCategory === category.value;
                return (
                  <button
                    key={category.value}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category.value);
                      setPage(1);
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-all",
                      isActive
                        ? "border-philpzo-burgundy bg-philpzo-burgundy text-white shadow-subtle dark:border-philpzo-gold dark:bg-philpzo-gold dark:text-[#181316]"
                        : "border-vault-border bg-white text-vault-body hover:border-philpzo-burgundy/40 hover:bg-philpzo-ivory-light dark:bg-porcelain-100 dark:hover:border-philpzo-gold/40 dark:hover:bg-porcelain-200",
                    )}
                  >
                    {category.label}
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-[11px] font-medium text-vault-muted">
              {total} total files
            </span>
          </div>
        </CardContent>
      </Card>

      {actionNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {actionNotice}
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState label="Loading your encrypted files..." rows={3} />
      ) : files.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title={
            searchQuery || selectedCategory !== "all"
              ? "No matching files"
              : "Your private vault is empty"
          }
          badgeText={searchQuery || selectedCategory !== "all" ? "Filtered" : "Ready"}
          description={
            searchQuery || selectedCategory !== "all"
              ? "Try clearing your search input or switching to the All Files category filter."
              : "Upload files above to store them privately in MinIO and manage them here."
          }
          action={
            searchQuery || selectedCategory !== "all" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                  setPage(1);
                }}
              >
                Reset Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {viewMode === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {files.map((file) => (
                <Card
                  key={file.id}
                  className="transition-all duration-200 hover:-translate-y-0.5 hover:border-philpzo-burgundy/40 hover:shadow-elevated dark:hover:border-philpzo-gold/40"
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-vault-border bg-philpzo-ivory-light dark:bg-porcelain-200">
                        <FileTypeIcon extension={file.extension} category={file.category} />
                      </div>
                      <FileActionsMenu
                        file={file}
                        onViewDetails={setDetailTarget}
                        onDownload={(target) => void handleDownload(target)}
                        onShare={setShareTarget}
                        onRename={setRenameTarget}
                        onMove={setMoveTarget}
                        onDelete={setDeleteTarget}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailTarget(file)}
                      className="mt-3 block w-full truncate text-left text-sm font-semibold text-vault-ink transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                      title={file.original_filename}
                    >
                      {file.original_filename}
                    </button>
                    <p className="mt-1 truncate font-mono text-[11px] text-vault-muted">
                      {file.mime_type}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <ProcessingStatusBadge
                        status={file.processing_status}
                        attempts={file.processing_attempts}
                      />
                      <ScanStatusBadge
                        scanStatus={file.scan_status}
                        fileStatus={file.status}
                      />
                    </div>
                    {file.processing_error ? (
                      <p
                        className="mt-1.5 line-clamp-2 text-[11px] text-amber-800 dark:text-amber-300"
                        title={file.processing_error}
                      >
                        {file.processing_error}
                      </p>
                    ) : null}
                    {file.status !== "quarantined" &&
                    (file.processing_status === "failed" ||
                      file.processing_status === "unavailable" ||
                      file.scan_status === "failed") ? (
                      <button
                        type="button"
                        disabled={retryingId === file.id}
                        onClick={() => void handleRetryFile(file)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-philpzo-burgundy hover:underline disabled:opacity-50 dark:text-philpzo-gold"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {retryingId === file.id ? "Retrying..." : "Retry Processing"}
                      </button>
                    ) : null}
                    <div className="mt-3 flex items-center justify-between border-t border-vault-border/70 pt-3 text-xs text-vault-muted">
                      <span>{formatBytes(file.size_bytes)}</span>
                      <span>{new Date(file.created_at).toLocaleDateString()}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-left text-sm">
                  <thead className="hidden border-b border-vault-border bg-philpzo-ivory-light/70 text-xs text-vault-muted dark:bg-porcelain-100 md:table-header-group">
                    <tr>
                      <th className="px-5 py-3 font-medium">Name</th>
                      <th className="px-5 py-3 font-medium">Type</th>
                      <th className="px-5 py-3 font-medium">Processing &amp; Scan</th>
                      <th className="px-5 py-3 font-medium">Size</th>
                      <th className="px-5 py-3 font-medium">Uploaded</th>
                      <th className="px-5 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-vault-border/70">
                    {files.map((file) => (
                      <tr
                        key={file.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4 transition-colors hover:bg-philpzo-ivory-light/60 dark:hover:bg-porcelain-200/40 md:table-row md:p-0"
                      >
                        <td className="min-w-0 flex-1 font-medium text-vault-ink md:px-5 md:py-3.5">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(file)}
                            className="inline-flex max-w-full items-center gap-2.5 text-left transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                          >
                            <FileTypeIcon extension={file.extension} category={file.category} />
                            <span className="truncate">{file.original_filename}</span>
                          </button>
                        </td>
                        <td className="order-3 text-xs text-vault-body md:order-none md:table-cell md:px-5 md:py-3.5">
                          <Badge variant="neutral">{file.extension.toUpperCase()}</Badge>
                        </td>
                        <td className="order-4 w-full text-xs md:order-none md:w-auto md:table-cell md:px-5 md:py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ProcessingStatusBadge
                              status={file.processing_status}
                              attempts={file.processing_attempts}
                            />
                            <ScanStatusBadge
                              scanStatus={file.scan_status}
                              fileStatus={file.status}
                            />
                          </div>
                          {file.processing_error ? (
                            <p className="mt-1 max-w-xs truncate text-[11px] text-amber-800 dark:text-amber-300">
                              {file.processing_error}
                            </p>
                          ) : null}
                        </td>
                        <td className="order-5 text-xs text-vault-body md:order-none md:table-cell md:px-5 md:py-3.5">
                          {formatBytes(file.size_bytes)}
                        </td>
                        <td className="order-6 text-xs text-vault-muted md:order-none md:table-cell md:px-5 md:py-3.5">
                          {new Date(file.created_at).toLocaleDateString()}
                        </td>
                        <td className="order-2 ml-auto text-right md:order-none md:ml-0 md:table-cell md:px-5 md:py-3.5">
                          <FileActionsMenu
                            file={file}
                            onViewDetails={setDetailTarget}
                            onDownload={(target) => void handleDownload(target)}
                            onShare={setShareTarget}
                            onRename={setRenameTarget}
                            onMove={setMoveTarget}
                            onDelete={setDeleteTarget}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Pagination */}
          {totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vault-border bg-white px-4 py-3 text-xs dark:bg-slate-900">
              <span className="text-vault-muted">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {accessToken ? (
        <>
          <FileModals
            accessToken={accessToken}
            detailTarget={detailTarget}
            renameTarget={renameTarget}
            moveTarget={moveTarget}
            deleteTarget={deleteTarget}
            onCloseAll={() => {
              setDetailTarget(null);
              setRenameTarget(null);
              setMoveTarget(null);
              setDeleteTarget(null);
            }}
            onFileChanged={() => void loadFiles()}
            onFileDeleted={() => {
              void loadFiles();
              void reloadProfile();
            }}
          />
          <CreateShareDialog
            open={shareTarget !== null}
            accessToken={accessToken}
            initialFile={shareTarget}
            onClose={() => setShareTarget(null)}
            onShareCreated={(created) => {
              setActionNotice(`Created share link for "${created.share.filename}".`);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
