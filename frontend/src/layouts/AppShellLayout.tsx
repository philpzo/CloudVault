import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { ModuleNoticeBanner } from "@/components/layout/ModuleNoticeBanner";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useAuth } from "@/hooks/useAuth";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import { useSidebar } from "@/hooks/useSidebar";
import type { UserProfile } from "@/types/api";
import { formatBytes } from "@/utils/format";

const routeMetadata: Record<string, { title: string; subtitle: string }> = {
  "/app": {
    title: "Dashboard",
    subtitle: "Authenticated workspace overview, quota allocation, and API telemetry",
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
    subtitle: "Zero-trust posture, active JWT/refresh session governance, and roadmap",
  },
};

export interface AppShellContext {
  user: UserProfile;
  showPreviewData: boolean;
  openModuleDialog: (actionName: string, targetModule?: string) => void;
  healthState: ReturnType<typeof useHealthStatus>["state"];
  healthData: ReturnType<typeof useHealthStatus>["data"];
  refreshHealth: ReturnType<typeof useHealthStatus>["refresh"];
}

export function AppShellLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isMobileOpen, openMobile, closeMobile } = useSidebar();
  const { state: healthState, data: healthData, refresh: refreshHealth } = useHealthStatus();

  const [showPreviewData, setShowPreviewData] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    actionName: string;
    targetModule: string;
  } | null>(null);

  if (!user) return null;

  const meta = routeMetadata[location.pathname] ?? {
    title: "CloudVault Workspace",
    subtitle: "Zero-trust cloud file storage foundation",
  };

  const openModuleDialog = (actionName: string, targetModule = "Module 3+") => {
    setPendingAction({ actionName, targetModule });
  };

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-porcelain-50 text-vault-ink">
      <Sidebar isMobileOpen={isMobileOpen} onCloseMobile={closeMobile} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          user={user}
          onOpenMobileMenu={openMobile}
          healthState={healthState}
          onRefreshHealth={() => void refreshHealth()}
          onOpenProfileModal={() => setProfileDialogOpen(true)}
          onLogout={() => void handleLogout()}
          isLoggingOut={isLoggingOut}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <ModuleNoticeBanner
            showPreviewData={showPreviewData}
            onTogglePreviewData={() => setShowPreviewData((prev) => !prev)}
          />

          <Outlet
            context={
              {
                user,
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
        title="Authenticated Account Profile"
        description="Verified from GET /api/v1/auth/me with in-memory JWT & HttpOnly refresh cookie."
        footer={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleLogout()}
              isLoading={isLoggingOut}
            >
              Logout
            </Button>
            <Button size="sm" onClick={() => setProfileDialogOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3.5">
            <div>
              <p className="text-sm font-semibold text-navy-900">{user.full_name}</p>
              <p className="text-xs text-vault-muted">{user.email}</p>
            </div>
            <Badge variant="success">{user.account_status}</Badge>
          </div>
          <div className="space-y-1.5 rounded-lg border border-vault-border bg-white p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-vault-muted">User UUID</span>
              <span className="font-mono text-navy-900">{user.id}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-vault-muted">Allocated Quota</span>
              <span className="font-medium text-navy-900">
                {user.storage_quota
                  ? `${formatBytes(user.storage_quota.used_storage_bytes)} / ${formatBytes(user.storage_quota.max_storage_bytes)}`
                  : "Pending"}
              </span>
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title={pendingAction ? `${pendingAction.actionName} — Available in ${pendingAction.targetModule}` : ""}
        description="Authentication and MinIO object uploads are live in Module 3; folders and sharing activate in Module 4+."
        footer={
          <Button size="sm" onClick={() => setPendingAction(null)}>
            Close
          </Button>
        }
      >
        <p className="text-sm leading-relaxed text-vault-body">
          Your session is authenticated as <span className="font-semibold text-navy-900">{user.email}</span>.
          Folder hierarchies and expiring share tokens will be wired to your private objects in upcoming modules.
        </p>
      </Dialog>
    </div>
  );
}
