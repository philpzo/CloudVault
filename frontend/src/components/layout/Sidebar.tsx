import { NavLink } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Clock,
  FileText,
  FolderKanban,
  HardDrive,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  Lock,
  MailCheck,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { cn } from "@/utils/cn";

export interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

export interface NavGroup {
  heading: string;
  items: NavItem[];
}

export const APP_NAV_GROUPS: NavGroup[] = [
  {
    heading: "Workspace",
    items: [
      { label: "Overview", to: "/app", icon: LayoutDashboard, end: true },
      { label: "My Files", to: "/app/files", icon: FileText },
      { label: "My Folders", to: "/app/folders", icon: FolderKanban },
      { label: "Recent Files", to: "/app/recent", icon: Clock },
      { label: "Starred", to: "/app/starred", icon: Star },
    ],
  },
  {
    heading: "Sharing",
    items: [
      { label: "Shared With Me", to: "/app/shared-with-me", icon: Inbox },
      { label: "Shared By Me", to: "/app/sharing", icon: Send },
      { label: "Pending Invitations", to: "/app/pending-invitations", icon: MailCheck },
    ],
  },
  {
    heading: "Storage & Account",
    items: [
      { label: "Trash", to: "/app/trash", icon: Trash2 },
      { label: "Storage Overview", to: "/app/storage", icon: HardDrive },
      { label: "Account Settings", to: "/app/settings", icon: Settings },
      { label: "Security & Privacy", to: "/app/security", icon: ShieldCheck },
      { label: "Activity Log", to: "/app/activity", icon: Activity },
      { label: "Help & Support", to: "/app/help", icon: HelpCircle },
    ],
  },
];

interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-[#161216] text-stone-200">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <NavLink to="/" onClick={onNavigate} className="focus:outline-none">
          <CloudVaultLogo size="sm" inverted showTagline />
        </NavLink>
        <button
          type="button"
          onClick={onNavigate}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-400 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {APP_NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            <div className="flex items-center gap-2 px-3 pb-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#D6A84B]">
                {group.heading}
              </p>
              <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2.5 rounded-r-lg px-3 py-2 text-xs font-medium transition-all",
                      isActive
                        ? "bg-philpzo-burgundy text-white border-l-2 border-philpzo-gold shadow-subtle"
                        : "border-l-2 border-transparent text-stone-300 hover:bg-white/[0.06] hover:text-white",
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-white/10 bg-[#120E12]/70 p-4">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">
            Screen Type
          </p>
          <ScreenTypeSelector variant="segmented" inverted />
        </div>

        <div className="rounded-xl border border-[#D6A84B]/20 bg-white/[0.04] px-3 py-2.5 text-[11px]">
          <div className="flex items-center gap-1.5 font-semibold text-[#D6A84B]">
            <Lock className="h-3.5 w-3.5" />
            <span>Private Cloud Vault</span>
          </div>
          <p className="mt-0.5 text-stone-300/80">A product by PHILPZO</p>
        </div>

        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </NavLink>
      </div>
    </div>
  );
}

export function Sidebar({ isMobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#161216] lg:block">
        <SidebarContent />
      </aside>

      {isMobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-[100dvh] w-72 max-w-[85vw] shadow-elevated">
            <SidebarContent onNavigate={onCloseMobile} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
