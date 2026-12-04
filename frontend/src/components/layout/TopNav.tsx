import { Menu, Search, User } from "lucide-react";
import { BackendHealthBadge } from "@/components/common/BackendHealthBadge";
import { Badge } from "@/components/ui/Badge";
import type { HealthConnectionState } from "@/types/api";

interface TopNavProps {
  pageTitle: string;
  pageSubtitle: string;
  onOpenMobileMenu: () => void;
  healthState: HealthConnectionState;
  onRefreshHealth: () => void;
  onOpenProfileNotice: () => void;
}

export function TopNav({
  pageTitle,
  pageSubtitle,
  onOpenMobileMenu,
  healthState,
  onRefreshHealth,
  onOpenProfileNotice,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-vault-border bg-white/95 backdrop-blur-sm">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vault-border bg-white text-navy-900 hover:bg-porcelain-100 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-semibold text-navy-900 sm:text-lg">
                {pageTitle}
              </h1>
              <Badge variant="preview" className="hidden sm:inline-flex">
                UI Shell
              </Badge>
            </div>
            <p className="hidden truncate text-xs text-vault-muted sm:block">
              {pageSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="hidden md:flex items-center gap-2 rounded-lg border border-vault-border bg-porcelain-50 px-3 py-1.5 text-xs text-vault-muted">
            <Search className="h-3.5 w-3.5" />
            <span>Global search (Module 2+)</span>
          </div>

          <BackendHealthBadge
            state={healthState}
            onRefresh={onRefreshHealth}
            compact
          />

          <button
            type="button"
            onClick={onOpenProfileNotice}
            className="flex items-center gap-2 rounded-lg border border-vault-border bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-porcelain-50"
            title="Profile placeholder (Authentication implemented in later modules)"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-navy-900 text-white">
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="hidden sm:flex flex-col leading-tight">
              <span className="text-xs font-semibold text-navy-900">Sujan S</span>
              <span className="text-[10px] text-vault-muted">Profile Placeholder</span>
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
