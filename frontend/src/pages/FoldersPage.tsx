import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ChevronRight,
  Folder,
  FolderInput,
  FolderPlus,
  Home,
  Pencil,
  Share2,
  Trash2,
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import { fetchUserFiles, getFileDownloadUrl } from "@/services/fileService";
import {
  createFolder,
  deleteFolder,
  fetchFolderDetail,
  listFolders,
  updateFolder,
} from "@/services/folderService";
import type {
  BreadcrumbItem,
  FileRecordItem,
  FolderSummary,
} from "@/types/api";
import { formatBytes } from "@/utils/format";

export function FoldersPage() {
  const { accessToken, reloadProfile } = useAuth();

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [subfolders, setSubfolders] = useState<FolderSummary[]>([]);
  const [files, setFiles] = useState<FileRecordItem[]>([]);
  const [allFolders, setAllFolders] = useState<FolderSummary[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Folder dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [renameFolderTarget, setRenameFolderTarget] = useState<FolderSummary | null>(null);
  const [renameFolderName, setRenameFolderName] = useState("");
  const [moveFolderTarget, setMoveFolderTarget] = useState<FolderSummary | null>(null);
  const [moveFolderParentId, setMoveFolderParentId] = useState<string>("");
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderSummary | null>(null);
  const [folderSubmitting, setFolderSubmitting] = useState(false);
  const [folderModalError, setFolderModalError] = useState<string | null>(null);

  // File modals
  const [detailFile, setDetailFile] = useState<FileRecordItem | null>(null);
  const [shareFile, setShareFile] = useState<FileRecordItem | null>(null);
  const [shareFolder, setShareFolder] = useState<FolderSummary | null>(null);
  const [renameFile, setRenameFile] = useState<FileRecordItem | null>(null);
  const [moveFile, setMoveFile] = useState<FileRecordItem | null>(null);
  const [deleteFileTarget, setDeleteFileTarget] = useState<FileRecordItem | null>(null);

  const loadFolderView = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setPageError(null);
      try {
        if (currentFolderId === null) {
          const [foldersRes, filesRes] = await Promise.all([
            listFolders(accessToken, { parent_id: null }, signal),
            fetchUserFiles(
              accessToken,
              { root_only: true, page: 1, page_size: 100 },
              signal,
            ),
          ]);
          if (signal?.aborted) return;
          setBreadcrumbs([]);
          setSubfolders(foldersRes.items);
          setFiles(filesRes.items);
        } else {
          const detail = await fetchFolderDetail(accessToken, currentFolderId, signal);
          if (signal?.aborted) return;
          setBreadcrumbs(detail.breadcrumbs);
          setSubfolders(detail.subfolders);
          setFiles(detail.files);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setPageError(err instanceof ApiError ? err.message : "Failed to load folder contents.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken, currentFolderId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFolderView(controller.signal);
    return () => controller.abort();
  }, [loadFolderView]);

  async function openMoveFolderDialog(folder: FolderSummary) {
    if (!accessToken) return;
    setFolderModalError(null);
    setMoveFolderTarget(folder);
    setMoveFolderParentId(folder.parent_id ?? "");
    try {
      const res = await listFolders(accessToken, { include_all: true });
      setAllFolders(res.items.filter((f) => f.id !== folder.id));
    } catch {
      setAllFolders([]);
    }
  }

  async function handleCreateFolder(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    if (!createName.trim()) {
      setFolderModalError("Folder name is required.");
      return;
    }
    setFolderSubmitting(true);
    setFolderModalError(null);
    try {
      await createFolder(accessToken, {
        name: createName.trim(),
        parent_id: currentFolderId,
      });
      setCreateOpen(false);
      setCreateName("");
      void loadFolderView();
    } catch (err) {
      setFolderModalError(err instanceof ApiError ? err.message : "Failed to create folder.");
    } finally {
      setFolderSubmitting(false);
    }
  }

  async function handleRenameFolder(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !renameFolderTarget) return;
    if (!renameFolderName.trim()) {
      setFolderModalError("Folder name is required.");
      return;
    }
    setFolderSubmitting(true);
    setFolderModalError(null);
    try {
      await updateFolder(accessToken, renameFolderTarget.id, {
        name: renameFolderName.trim(),
      });
      setRenameFolderTarget(null);
      void loadFolderView();
    } catch (err) {
      setFolderModalError(err instanceof ApiError ? err.message : "Failed to rename folder.");
    } finally {
      setFolderSubmitting(false);
    }
  }

  async function handleMoveFolder(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !moveFolderTarget) return;
    setFolderSubmitting(true);
    setFolderModalError(null);
    try {
      await updateFolder(accessToken, moveFolderTarget.id, {
        parent_id: moveFolderParentId === "" ? null : moveFolderParentId,
      });
      setMoveFolderTarget(null);
      void loadFolderView();
    } catch (err) {
      setFolderModalError(err instanceof ApiError ? err.message : "Failed to move folder.");
    } finally {
      setFolderSubmitting(false);
    }
  }

  async function handleDeleteFolderConfirm() {
    if (!accessToken || !deleteFolderTarget) return;
    setFolderSubmitting(true);
    setFolderModalError(null);
    try {
      await deleteFolder(accessToken, deleteFolderTarget.id);
      setDeleteFolderTarget(null);
      void loadFolderView();
    } catch (err) {
      setFolderModalError(
        err instanceof ApiError ? err.message : "Failed to delete folder.",
      );
    } finally {
      setFolderSubmitting(false);
    }
  }

  async function handleDownload(file: FileRecordItem) {
    if (!accessToken) return;
    setActionNotice(null);
    setPageError(null);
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
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Failed to download file.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb Navigation & New Folder CTA */}
      <Card className="border-vault-border/90">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1.5 text-sm">
            <button
              type="button"
              onClick={() => setCurrentFolderId(null)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                currentFolderId === null
                  ? "bg-philpzo-burgundy/10 text-philpzo-burgundy ring-1 ring-philpzo-burgundy/20 dark:bg-philpzo-gold/15 dark:text-philpzo-gold dark:ring-philpzo-gold/30"
                  : "text-vault-muted hover:bg-philpzo-ivory-light hover:text-vault-ink dark:hover:bg-porcelain-200"
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              <span>Vault Root</span>
            </button>

            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <div key={crumb.id} className="inline-flex items-center gap-1.5">
                  <ChevronRight className="h-3.5 w-3.5 text-vault-muted" />
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(crumb.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                      isLast
                        ? "bg-philpzo-burgundy/10 text-philpzo-burgundy ring-1 ring-philpzo-burgundy/20 dark:bg-philpzo-gold/15 dark:text-philpzo-gold dark:ring-philpzo-gold/30"
                        : "text-vault-muted hover:bg-philpzo-ivory-light hover:text-vault-ink dark:hover:bg-porcelain-200"
                    }`}
                  >
                    {crumb.name}
                  </button>
                </div>
              );
            })}
          </nav>

          <Button
            size="md"
            onClick={() => {
              setFolderModalError(null);
              setCreateName("");
              setCreateOpen(true);
            }}
          >
            <FolderPlus className="h-4 w-4" />
            New Folder
          </Button>
        </CardContent>
      </Card>

      {actionNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {actionNotice}
        </div>
      ) : null}

      {pageError ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState label="Loading folder hierarchy..." rows={3} />
      ) : (
        <>
          {/* Subfolders Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-vault-muted">
                Folders ({subfolders.length})
              </h2>
            </div>

            {subfolders.length === 0 && files.length === 0 ? (
              <EmptyState
                icon={<Folder className="h-5 w-5" />}
                title="This folder is empty"
                badgeText="Empty Directory"
                description="Create a subfolder or upload files directly into this location."
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setFolderModalError(null);
                      setCreateName("");
                      setCreateOpen(true);
                    }}
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    New Folder
                  </Button>
                }
              />
            ) : subfolders.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {subfolders.map((folder) => (
                  <Card
                    key={folder.id}
                    className="group transition-all duration-200 hover:-translate-y-0.5 hover:border-philpzo-burgundy/40 hover:shadow-elevated dark:hover:border-philpzo-gold/40"
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setCurrentFolderId(folder.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-philpzo-burgundy/20 bg-philpzo-ivory-light text-philpzo-burgundy shadow-subtle transition-colors group-hover:border-philpzo-burgundy/40 dark:border-philpzo-gold/30 dark:bg-philpzo-gold/10 dark:text-philpzo-gold dark:group-hover:border-philpzo-gold/50">
                            <Folder className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-vault-ink transition-colors group-hover:text-philpzo-burgundy dark:group-hover:text-philpzo-gold">
                              {folder.name}
                            </p>
                            <p className="text-xs text-vault-muted">
                              {folder.subfolder_count} folders • {folder.file_count} files
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setShareFolder(folder)}
                            aria-label={`Share folder ${folder.name}`}
                            title="Share folder"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vault-muted transition-colors hover:bg-philpzo-burgundy/10 hover:text-philpzo-burgundy dark:hover:bg-philpzo-gold/15 dark:hover:text-philpzo-gold"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFolderModalError(null);
                              setRenameFolderName(folder.name);
                              setRenameFolderTarget(folder);
                            }}
                            aria-label={`Rename folder ${folder.name}`}
                            title="Rename folder"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-vault-ink dark:hover:bg-porcelain-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void openMoveFolderDialog(folder)}
                            aria-label={`Move folder ${folder.name}`}
                            title="Move folder"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vault-muted transition-colors hover:bg-porcelain-100 hover:text-vault-ink dark:hover:bg-porcelain-200"
                          >
                            <FolderInput className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFolderModalError(null);
                              setDeleteFolderTarget(folder);
                            }}
                            aria-label={`Delete folder ${folder.name}`}
                            title="Delete empty folder"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vault-muted transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : null}
          </div>

          {/* Direct Upload to Active Folder */}
          {accessToken ? (
            <FileUploadPanel
              accessToken={accessToken}
              folderId={currentFolderId}
              onUploadCompleted={() => {
                void loadFolderView();
                void reloadProfile();
              }}
            />
          ) : null}

          {/* Files Inside Active Folder */}
          {files.length > 0 ? (
            <Card>
              <CardHeader className="bg-philpzo-ivory-light/50 dark:bg-porcelain-100/50">
                <CardTitle className="font-serif text-lg tracking-tight">
                  Files in this location ({files.length})
                </CardTitle>
                <CardDescription>
                  Manage, download, rename, move, or delete files inside this directory
                </CardDescription>
              </CardHeader>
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
                            onClick={() => setDetailFile(file)}
                            className="inline-flex max-w-full items-center gap-2.5 text-left transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                          >
                            <FileTypeIcon extension={file.extension} category={file.category} />
                            <span className="truncate">{file.original_filename}</span>
                          </button>
                        </td>
                        <td className="order-3 text-xs md:order-none md:table-cell md:px-5 md:py-3.5">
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
                            onViewDetails={setDetailFile}
                            onDownload={(target) => void handleDownload(target)}
                            onShare={setShareFile}
                            onRename={setRenameFile}
                            onMove={setMoveFile}
                            onDelete={setDeleteFileTarget}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}

      {/* Create Folder Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Folder"
        description={
          breadcrumbs.length > 0
            ? `Inside /${breadcrumbs.map((b) => b.name).join("/")}`
            : "Inside Vault Root (/)"
        }
        footer={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={folderSubmitting}
            >
              Cancel
            </Button>
            <Button size="sm" type="submit" form="create-folder-form" isLoading={folderSubmitting}>
              Create Folder
            </Button>
          </div>
        }
      >
        <form id="create-folder-form" onSubmit={handleCreateFolder} className="space-y-3">
          {folderModalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{folderModalError}</span>
            </div>
          ) : null}
          <Input
            label="Folder name"
            placeholder="e.g. Architecture Specs"
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            disabled={folderSubmitting}
            autoFocus
          />
        </form>
      </Dialog>

      {/* Rename Folder Dialog */}
      <Dialog
        open={renameFolderTarget !== null}
        onClose={() => setRenameFolderTarget(null)}
        title="Rename Folder"
        footer={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRenameFolderTarget(null)}
              disabled={folderSubmitting}
            >
              Cancel
            </Button>
            <Button size="sm" type="submit" form="rename-folder-form" isLoading={folderSubmitting}>
              Save Name
            </Button>
          </div>
        }
      >
        <form id="rename-folder-form" onSubmit={handleRenameFolder} className="space-y-3">
          {folderModalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{folderModalError}</span>
            </div>
          ) : null}
          <Input
            label="Folder name"
            value={renameFolderName}
            onChange={(e) => setRenameFolderName(e.target.value)}
            disabled={folderSubmitting}
            autoFocus
          />
        </form>
      </Dialog>

      {/* Move Folder Dialog */}
      <Dialog
        open={moveFolderTarget !== null}
        onClose={() => setMoveFolderTarget(null)}
        title="Move Folder"
        description={`Choose a new parent folder for "${moveFolderTarget?.name ?? ""}". Circular moves are blocked.`}
        footer={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMoveFolderTarget(null)}
              disabled={folderSubmitting}
            >
              Cancel
            </Button>
            <Button size="sm" type="submit" form="move-folder-form" isLoading={folderSubmitting}>
              Move Folder
            </Button>
          </div>
        }
      >
        <form id="move-folder-form" onSubmit={handleMoveFolder} className="space-y-3">
          {folderModalError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{folderModalError}</span>
            </div>
          ) : null}
          <div>
            <label
              htmlFor="move-folder-parent"
              className="mb-1.5 block text-xs font-medium text-navy-900 dark:text-slate-200"
            >
              Parent Folder
            </label>
            <select
              id="move-folder-parent"
              value={moveFolderParentId}
              onChange={(e) => setMoveFolderParentId(e.target.value)}
              disabled={folderSubmitting}
              className="h-9 w-full rounded-lg border border-vault-border bg-white px-3 text-sm text-navy-900 focus:border-electric-500 focus:outline-none focus:ring-2 focus:ring-electric-500/15 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Vault Root (/)</option>
              {allFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Dialog>

      {/* Delete Folder Confirmation Dialog */}
      <Dialog
        open={deleteFolderTarget !== null}
        onClose={() => setDeleteFolderTarget(null)}
        title="Delete Folder"
        description="Only empty folders can be deleted safely."
        footer={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDeleteFolderTarget(null)}
              disabled={folderSubmitting}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => void handleDeleteFolderConfirm()}
              isLoading={folderSubmitting}
            >
              Delete Folder
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {folderModalError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{folderModalError}</span>
            </div>
          ) : null}
          <p className="text-sm text-vault-body">
            Delete folder{" "}
            <span className="font-semibold text-navy-900 dark:text-slate-100">{deleteFolderTarget?.name}</span>?
          </p>
        </div>
      </Dialog>

      {accessToken ? (
        <>
          <FileModals
            accessToken={accessToken}
            detailTarget={detailFile}
            renameTarget={renameFile}
            moveTarget={moveFile}
            deleteTarget={deleteFileTarget}
            onCloseAll={() => {
              setDetailFile(null);
              setRenameFile(null);
              setMoveFile(null);
              setDeleteFileTarget(null);
            }}
            onFileChanged={() => void loadFolderView()}
            onFileDeleted={() => {
              void loadFolderView();
              void reloadProfile();
            }}
          />
          <CreateShareDialog
            open={shareFile !== null || shareFolder !== null}
            accessToken={accessToken}
            initialFile={shareFile}
            initialFolder={shareFolder}
            onClose={() => {
              setShareFile(null);
              setShareFolder(null);
            }}
            onShareCreated={(created) => {
              setActionNotice(`Created share link for "${created.share.resource_name}".`);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
