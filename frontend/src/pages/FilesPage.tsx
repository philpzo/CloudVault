import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PREVIEW_FILES } from "@/data/demoPreview";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import type { FileCategory, PreviewFileItem, ViewMode } from "@/types/ui";
import { cn } from "@/utils/cn";
import { formatBytes } from "@/utils/format";

const CATEGORIES: { value: FileCategory; label: string }[] = [
  { value: "all", label: "All Files" },
  { value: "documents", label: "Documents" },
  { value: "images", label: "Images" },
  { value: "archives", label: "Archives" },
  { value: "code", label: "Code & Policy" },
];

function CategoryIcon({ category }: { category: PreviewFileItem["category"] }) {
  switch (category) {
    case "images":
      return <FileImage className="h-5 w-5 text-electric-600" />;
    case "archives":
      return <FileArchive className="h-5 w-5 text-indigo-600" />;
    case "code":
      return <FileCode2 className="h-5 w-5 text-navy-800" />;
    default:
      return <FileText className="h-5 w-5 text-electric-600" />;
  }
}

export function FilesPage() {
  const { showPreviewData, openModuleDialog } = useOutletContext<AppShellContext>();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<FileCategory>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const filteredFiles = useMemo(() => {
    if (!showPreviewData) return [];
    return PREVIEW_FILES.filter((item) => {
      const matchesCategory =
        selectedCategory === "all" || item.category === selectedCategory;
      const matchesSearch = item.name
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [showPreviewData, selectedCategory, searchQuery]);

  return (
    <div className="space-y-5">
      {/* File Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="w-full md:max-w-sm">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search files by name..."
                aria-label="Search files"
                leadingIcon={<Search className="h-4 w-4" />}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="group"
                aria-label="Display layout"
                className="inline-flex rounded-lg border border-vault-border bg-porcelain-50 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    viewMode === "grid"
                      ? "bg-white text-navy-900 shadow-subtle"
                      : "text-vault-muted hover:text-navy-900",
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
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    viewMode === "list"
                      ? "bg-white text-navy-900 shadow-subtle"
                      : "text-vault-muted hover:text-navy-900",
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
              </div>

              <Button
                size="md"
                onClick={() => openModuleDialog("Upload File", "Module 3 (Storage)")}
              >
                <Upload className="h-4 w-4" />
                Upload File
              </Button>
            </div>
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-2 border-t border-vault-border/70 pt-3">
            <span className="mr-1 text-xs font-medium text-vault-muted">Category:</span>
            {CATEGORIES.map((category) => {
              const isActive = selectedCategory === category.value;
              return (
                <button
                  key={category.value}
                  type="button"
                  onClick={() => setSelectedCategory(category.value)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    isActive
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50",
                  )}
                >
                  {category.label}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Content / Empty State */}
      {filteredFiles.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title={
            showPreviewData
              ? "No matching sample files"
              : "Your file vault is empty"
          }
          badgeText={showPreviewData ? "Filtered Result" : "Module 1 Empty State"}
          description={
            showPreviewData
              ? "Try clearing your search input or selecting the All Files category filter."
              : "Upload operations, presigned URLs, and MinIO object persistence will be implemented in later modules. Use the top banner to inspect sample layout cards."
          }
          action={
            showPreviewData ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                }}
              >
                Reset Filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => openModuleDialog("Upload File", "Module 3 (Storage)")}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload File
              </Button>
            )
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredFiles.map((file) => (
            <Card key={file.id} className="transition-colors hover:border-slate-300">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-vault-border bg-porcelain-50">
                    <CategoryIcon category={file.category} />
                  </div>
                  <Badge variant="preview">Sample</Badge>
                </div>
                <p className="mt-3 truncate text-sm font-semibold text-navy-900" title={file.name}>
                  {file.name}
                </p>
                <p className="mt-1 font-mono text-[11px] text-vault-muted">
                  {file.folderPath}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-vault-border/70 pt-3 text-xs text-vault-muted">
                  <span>{formatBytes(file.sizeBytes)}</span>
                  <span>{file.updatedAtLabel}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-vault-border bg-porcelain-50 text-xs text-vault-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Category</th>
                  <th className="px-5 py-3 font-medium">Path</th>
                  <th className="px-5 py-3 font-medium">Size</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vault-border/70">
                {filteredFiles.map((file) => (
                  <tr key={file.id} className="hover:bg-porcelain-50">
                    <td className="px-5 py-3.5 font-medium text-navy-900">
                      <span className="inline-flex items-center gap-2.5">
                        <CategoryIcon category={file.category} />
                        {file.name}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 capitalize text-xs text-vault-body">
                      {file.category}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-vault-muted">
                      {file.folderPath}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-vault-body">
                      {formatBytes(file.sizeBytes)}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="preview">Sample</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
