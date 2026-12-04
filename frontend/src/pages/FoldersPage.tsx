import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { ChevronRight, Folder, FolderPlus, Home, Lock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PREVIEW_FOLDERS } from "@/data/demoPreview";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { formatBytes } from "@/utils/format";

export function FoldersPage() {
  const { showPreviewData, openModuleDialog } = useOutletContext<AppShellContext>();
  const [activePath, setActivePath] = useState<string[]>(["Vault Root"]);

  return (
    <div className="space-y-5">
      {/* Folder Navigation Header */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1.5 text-sm">
            {activePath.map((segment, index) => {
              const isLast = index === activePath.length - 1;
              return (
                <div key={`${segment}-${index}`} className="inline-flex items-center gap-1.5">
                  {index > 0 ? <ChevronRight className="h-4 w-4 text-slate-400" /> : null}
                  <button
                    type="button"
                    onClick={() => setActivePath(activePath.slice(0, index + 1))}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                      isLast
                        ? "bg-porcelain-100 text-navy-900"
                        : "text-vault-muted hover:bg-porcelain-50 hover:text-navy-900"
                    }`}
                  >
                    {index === 0 ? <Home className="h-3.5 w-3.5" /> : null}
                    <span>{segment}</span>
                  </button>
                </div>
              );
            })}
          </nav>

          <Button
            size="md"
            onClick={() => openModuleDialog("Create Folder", "Module 3 (Folders)")}
          >
            <FolderPlus className="h-4 w-4" />
            New Folder
          </Button>
        </CardContent>
      </Card>

      {/* Folder Overview Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardDescription>Current Directory</CardDescription>
            <CardTitle className="font-mono text-sm">
              /{activePath.slice(1).join("/")}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardDescription>Total Folders</CardDescription>
            <CardTitle className="text-lg">
              {showPreviewData ? PREVIEW_FOLDERS.length : 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardDescription>Default Inheritance</CardDescription>
            <CardTitle className="inline-flex items-center gap-1.5 text-sm">
              <Lock className="h-3.5 w-3.5 text-electric-600" />
              Zero-Trust Private
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Folder Cards or Empty State */}
      {showPreviewData ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PREVIEW_FOLDERS.map((folder) => (
            <Card
              key={folder.id}
              className="transition-colors hover:border-slate-300"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-vault-border bg-electric-50 text-electric-600">
                    <Folder className="h-5 w-5" />
                  </div>
                  <Badge variant="preview">Sample</Badge>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePath(["Vault Root", folder.name])}
                  className="mt-3 block text-left text-base font-semibold text-navy-900 hover:text-electric-600"
                >
                  {folder.name}
                </button>
                <p className="mt-1 text-xs text-vault-muted">{folder.policyLabel}</p>
                <div className="mt-4 flex items-center justify-between border-t border-vault-border/70 pt-3 text-xs text-vault-muted">
                  <span>{folder.itemCount} items (preview)</span>
                  <span>{formatBytes(folder.sizeBytes)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Folder className="h-5 w-5" />}
          title="No folders created yet"
          badgeText="Module 1 Empty State"
          description="Organize encrypted files into structured folders with explicit access boundaries once folder APIs are enabled in upcoming modules."
          action={
            <Button
              size="sm"
              onClick={() => openModuleDialog("Create Folder", "Module 3 (Folders)")}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              New Folder
            </Button>
          }
        />
      )}
    </div>
  );
}
