import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ModuleNoticeBanner } from "@/components/layout/ModuleNoticeBanner";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import { useSidebar } from "@/hooks/useSidebar";

const routeMetadata: Record<string, { title: string; subtitle: string }> = {
  "/app": {
    title: "Dashboard",
    subtitle: "Vault overview, storage allocation preview, and backend connectivity",
  },
  "/app/files": {
    title: "Files",
    subtitle: "Encrypted object workspace toolbar, filters, and grid/list views",
  },
  "/app/folders": {
    title: "Folders",
    subtitle: "Hierarchical folder organization and access policy overview",
  },
  "/app/sharing": {
    title: "Sharing",
    subtitle: "Expiring and revocable share link controls",
  },
  "/app/activity": {
    title: "Activity",
    subtitle: "Immutable zero-trust audit timeline and event categories",
  },
  "/app/security": {
    title: "Security",
    subtitle: "Zero-trust posture, session governance, and storage encryption roadmap",
  },
};

export interface AppShellContext {
  showPreviewData: boolean;
  openModuleDialog: (actionName: string, targetModule?: string) => void;
  healthState: ReturnType<typeof useHealthStatus>["state"];
  healthData: ReturnType<typeof useHealthStatus>["data"];
  refreshHealth: ReturnType<typeof useHealthStatus>["refresh"];
}

export function AppShellLayout() {
  const location = useLocation();
  const { isMobileOpen, openMobile, closeMobile } = useSidebar();
  const { state: healthState, data: healthData, refresh: refreshHealth } = useHealthStatus();

  const [showPreviewData, setShowPreviewData] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    actionName: string;
    targetModule: string;
  } | null>(null);

  const meta = routeMetadata[location.pathname] ?? {
    title: "CloudVault Workspace",
    subtitle: "Zero-trust cloud file storage foundation",
  };

  const openModuleDialog = (actionName: string, targetModule = "Module 2+") => {
    setPendingAction({ actionName, targetModule });
  };

  return (
    <div className="flex min-h-screen bg-porcelain-50 text-vault-ink">
      <Sidebar isMobileOpen={isMobileOpen} onCloseMobile={closeMobile} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          onOpenMobileMenu={openMobile}
          healthState={healthState}
          onRefreshHealth={() => void refreshHealth()}
          onOpenProfileNotice={() => setProfileDialogOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <ModuleNoticeBanner
            showPreviewData={showPreviewData}
            onTogglePreviewData={() => setShowPreviewData((prev) => !prev)}
          />

          <Outlet
            context={
              {
                showPreviewData,
                openModuleDialog,
                healthState,
                healthData,
                refreshHealth,
              } satisfies AppShellContext
            }
          />
        </main>
      </div>

      <Dialog
        open={profileDialogOpen}
        onClose={() => setProfileDialogOpen(false)}
        title="Profile Placeholder (Module 1)"
        description="Authentication and identity sessions are scheduled for the next implementation phase."
        footer={
          <Button size="sm" onClick={() => setProfileDialogOpen(false)}>
            Understood
          </Button>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3">
            <div>
              <p className="text-sm font-semibold text-navy-900">Sujan S</p>
              <p className="text-xs text-vault-muted">Developer Preview Shell</p>
            </div>
            <Badge variant="preview">Not Authenticated</Badge>
          </div>
          <p className="text-xs leading-relaxed text-vault-muted">
            Module 1 intentionally avoids simulated login flows. Real registration, JWT/session management, and zero-trust authorization will be wired in Module 2.
          </p>
        </div>
      </Dialog>

      <Dialog
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title={pendingAction ? `${pendingAction.actionName} — Available in ${pendingAction.targetModule}` : ""}
        description="Module 1 provides the UI foundation only and does not execute storage or mutation operations yet."
        footer={
          <Button size="sm" onClick={() => setPendingAction(null)}>
            Close
          </Button>
        }
      >
        <p className="text-sm leading-relaxed text-vault-body">
          This control demonstrates the planned CloudVault workflow. In Module 1, only{" "}
          <code className="rounded bg-porcelain-100 px-1.5 py-0.5 font-mono text-xs text-navy-900">
            GET /api/v1/health
          </code>{" "}
          is connected to the backend API.
        </p>
      </Dialog>
    </div>
  );
}
