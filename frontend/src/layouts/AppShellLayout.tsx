import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";
import { VaultAmbientVFX } from "@/components/common/VaultAmbientVFX";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useAuth } from "@/hooks/useAuth";
import { useSidebar } from "@/hooks/useSidebar";
import type { UserProfile } from "@/types/api";
import { formatBytes } from "@/utils/format";

const routeMetadata: Record<string, { title: string; subtitle: string }> = {
  "/app": {
    title: "Overview",
    subtitle: "Your personal CloudVault storage usage, recent files, and quick actions",
  },
  "/app/files": {
    title: "My Files",
    subtitle: "Upload, organize, preview, star, download, and share your private files",
  },
  "/app/folders": {
    title: "My Folders",
    subtitle: "Create nested directories and share entire folders with verified recipients",
  },
  "/app/recent": {
    title: "Recent Files",
    subtitle: "Quick access to your latest uploaded and modified files",
  },
  "/app/starred": {
    title: "Starred",
    subtitle: "Important files bookmarked for fast everyday access",
  },
  "/app/shared-with-me": {
    title: "Shared With Me",
    subtitle: "Files and folders shared directly with your verified account",
  },
  "/app/sharing": {
    title: "Shared By Me",
    subtitle: "Manage active outgoing shares and revoke access immediately anytime",
  },
  "/app/pending-invitations": {
    title: "Pending Invitations",
    subtitle: "Incoming file and folder shares waiting for email verification",
  },
  "/app/trash": {
    title: "Trash",
    subtitle: "Restore accidentally removed files or delete them permanently",
  },
  "/app/storage": {
    title: "Storage Overview",
    subtitle: "Monitor your storage capacity and usage across file categories",
  },
  "/app/settings": {
    title: "Account Settings",
    subtitle: "Manage your profile, email verification, password, and linked sign-in methods",
  },
  "/app/activity": {
    title: "Activity History",
    subtitle: "Review file access, uploads, and sharing events across your account",
  },
  "/app/security": {
    title: "Security & Privacy",
    subtitle: "Privacy posture, recipient controls, and account protection overview",
  },
  "/app/help": {
    title: "Help & Support",
    subtitle: "Guides for uploads, folder sharing, View Only links, and account recovery",
  },
};

export interface AppShellContext {
  user: UserProfile;
}

export function AppShellLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isMobileOpen, openMobile, closeMobile } = useSidebar();

  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  if (!user) return null;

  const meta = routeMetadata[location.pathname] ?? {
    title: "CloudVault",
    subtitle: "Private cloud file storage and controlled sharing by PHILPZO",
  };
  const isExplorerRoute =
    location.pathname.startsWith("/app/files") ||
    location.pathname.startsWith("/app/folders");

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
    <div className="relative flex min-h-screen bg-porcelain-50 text-vault-ink dark:bg-[#0C0A0C]">
      <VaultAmbientVFX variant={isExplorerRoute ? "explorer" : "dashboard"} />
      <Sidebar isMobileOpen={isMobileOpen} onCloseMobile={closeMobile} />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <TopNav
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          user={user}
          onOpenMobileMenu={openMobile}
          onOpenProfileModal={() => setProfileDialogOpen(true)}
          onGlobalSearch={handleGlobalSearch}
          onLogout={() => void handleLogout()}
          isLoggingOut={isLoggingOut}
        />

        <main
          key={location.pathname}
          className="animate-vault-enter relative z-10 mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-7 lg:px-8"
        >
          <Outlet context={{ user } satisfies AppShellContext} />
        </main>

        <footer className="border-t border-vault-border/25 bg-transparent px-4 py-3.5 text-center text-[11px] tracking-wide text-vault-muted sm:px-6 lg:px-8">
          CloudVault — A product by{" "}
          <span className="font-semibold text-philpzo-burgundy dark:text-[#D6A84B]">PHILPZO</span> · THINK BEYOND. CREATE BEYOND.
        </footer>
      </div>

      <Dialog
        open={profileDialogOpen}
        onClose={() => setProfileDialogOpen(false)}
        title="Account Profile"
        description="Your CloudVault workspace identity and storage allocation."
        footer={
          <div className="flex items-center gap-2">
            <Link to="/app/settings" onClick={() => setProfileDialogOpen(false)}>
              <Button size="sm" variant="outline">
                Account Settings
              </Button>
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleLogout()}
              isLoading={isLoggingOut}
            >
              Sign out
            </Button>
            <Button size="sm" onClick={() => setProfileDialogOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-porcelain-100/60 p-3.5 dark:bg-white/[0.04]">
            <div>
              <p className="text-sm font-semibold text-navy-900 dark:text-stone-100">{user.full_name}</p>
              <p className="text-xs text-vault-muted">{user.email}</p>
            </div>
            <Badge variant={user.email_verified ? "success" : "warning"}>
              {user.email_verified ? "Verified" : "Unverified"}
            </Badge>
          </div>
          <div className="divide-y divide-vault-border/30 rounded-xl bg-[#FCFBF8]/80 px-3.5 text-xs dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-vault-muted">Storage Used</span>
              <span className="font-medium text-navy-900 dark:text-stone-100">
                {user.storage_quota
                  ? `${formatBytes(user.storage_quota.used_storage_bytes)} / ${formatBytes(user.storage_quota.max_storage_bytes)}`
                  : "Unavailable"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-vault-muted">Member Since</span>
              <span className="font-medium text-navy-900 dark:text-stone-100">
                {new Date(user.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
