import { NavLink } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  FileText,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  Lock,
  Share2,
  ShieldCheck,
  X,
} from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";

export interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

export const APP_NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/app", icon: LayoutDashboard, end: true },
  { label: "Files", to: "/app/files", icon: FileText },
  { label: "Folders", to: "/app/folders", icon: FolderKanban },
  { label: "Sharing", to: "/app/sharing", icon: Share2 },
  { label: "Shared with Me", to: "/app/shared-with-me", icon: Inbox },
  { label: "Activity", to: "/app/activity", icon: Activity },
  { label: "Security", to: "/app/security", icon: ShieldCheck },
];

interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-navy-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-navy-800 px-5">
        <NavLink to="/" onClick={onNavigate} className="focus:outline-none">
          <CloudVaultLogo size="sm" inverted showTagline />
        </NavLink>
        <button
          type="button"
          onClick={onNavigate}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-navy-800 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 pt-5 pb-2">
        <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Vault Workspace
        </p>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 px-3">
        {APP_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-electric-500 text-white shadow-subtle"
                    : "text-slate-300 hover:bg-navy-800 hover:text-white",
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="m-3 rounded-xl border border-navy-700/80 bg-navy-800/70 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
            <Lock className="h-3.5 w-3.5 text-electric-100" />
            Zero-Trust Shell
          </span>
          <Badge variant="navy" className="border-navy-600 bg-navy-900 text-[10px]">
            v1.0.0
          </Badge>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          Zero-trust vault, MinIO private bucket, revocable shares, audit analytics, and Celery jobs.
        </p>
      </div>

      <div className="border-t border-navy-800 p-3">
        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-navy-800 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Landing Page</span>
        </NavLink>
      </div>
    </div>
  );
}

export function Sidebar({ isMobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-navy-800 lg:block">
        <SidebarContent />
      </aside>

      {isMobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-elevated">
            <SidebarContent onNavigate={onCloseMobile} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
