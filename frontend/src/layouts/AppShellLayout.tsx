import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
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
    subtitle: "Authenticated workspace overview, quota allocation, and live API telemetry",
  },
  "/app/files": {
    title: "Files",
    subtitle: "Encrypted object workspace, filters, uploads, and background scan status",
  },
  "/app/folders": {
    title: "Folders",
    subtitle: "Hierarchical folder organization and zero-trust access boundaries",
  },
  "/app/sharing": {
    title: "Sharing",
    subtitle: "Expiring, recipient-restricted, and immediately revocable share links",
  },
  "/app/activity": {
    title: "Activity",
    subtitle: "Immutable zero-trust audit timeline and event categories",
  },
  "/app/security": {
    title: "Security",
    subtitle: "Zero-trust posture and active JWT/refresh session governance",
  },
};

export interface AppShellContext {
  user: UserProfile;
  healthState: ReturnType<typeof useHealthStatus>["state"];
  healthData: ReturnType<typeof useHealthStatus>["data"];
  dbHealth: ReturnType<typeof useHealthStatus>["dbHealth"];
  refreshHealth: ReturnType<typeof useHealthStatus>["refresh"];
}

export function AppShellLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isMobileOpen, openMobile, closeMobile } = useSidebar();
  const {
    state: healthState,
    data: healthData,
    dbHealth,
    refresh: refreshHealth,
  } = useHealthStatus();

  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  if (!user) return null;

  const meta = routeMetadata[location.pathname] ?? {
    title: "CloudVault Workspace",
    subtitle: "Zero-trust cloud file storage and sharing",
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

  function handleGlobalSearch(query: string) {
    const trimmed = query.trim();
    if (!trimmed) {
      navigate("/app/files");
      return;
    }
    navigate(`/app/files?search=${encodeURIComponent(trimmed)}`);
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
          onGlobalSearch={handleGlobalSearch}
          onLogout={() => void handleLogout()}
          isLoggingOut={isLoggingOut}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <ModuleNoticeBanner />

          <Outlet
            context={
              {
                user,
                healthState,
                healthData,
                dbHealth,
                refreshHealth,
              } satisfies AppShellContext
            }
          />
        </main>
      </div>

      <Dialog
        open={profileDialogOpen}
        onClose={() => setProfileDialogOpen(false)}
        title="Account & Session Profile"
        description="Verified from GET /api/v1/auth/me with in-memory JWT & HttpOnly refresh cookie."
        footer={
          <div className="flex items-center gap-2">
            <Link to="/app/security" onClick={() => setProfileDialogOpen(false)}>
              <Button size="sm" variant="outline">
                Security &amp; Sessions
              </Button>
            </Link>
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-vault-muted">User UUID</span>
              <span className="truncate font-mono text-navy-900">{user.id}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-vault-muted">Allocated Quota</span>
              <span className="font-medium text-navy-900">
                {user.storage_quota
                  ? `${formatBytes(user.storage_quota.used_storage_bytes)} / ${formatBytes(user.storage_quota.max_storage_bytes)}`
                  : "Unavailable"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-vault-muted">Account Created</span>
              <span className="font-medium text-navy-900">
                {new Date(user.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
