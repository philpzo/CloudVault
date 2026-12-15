import { useState, type FormEvent } from "react";
import { LogOut, Menu, Search, User } from "lucide-react";
import type { UserProfile } from "@/types/api";

interface TopNavProps {
  pageTitle: string;
  pageSubtitle: string;
  user: UserProfile;
  onOpenMobileMenu: () => void;
  onOpenProfileModal: () => void;
  onGlobalSearch?: (query: string) => void;
  onLogout: () => void;
  isLoggingOut?: boolean;
}

export function TopNav({
  pageTitle,
  pageSubtitle,
  user,
  onOpenMobileMenu,
  onOpenProfileModal,
  onGlobalSearch,
  onLogout,
  isLoggingOut = false,
}: TopNavProps) {
  const [searchValue, setSearchValue] = useState("");

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    onGlobalSearch?.(searchValue);
  }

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
            <h1 className="truncate text-base font-semibold text-navy-900 sm:text-lg">
              {pageTitle}
            </h1>
            <p className="hidden truncate text-xs text-vault-muted sm:block">
              {pageSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex items-center gap-2 rounded-lg border border-vault-border bg-porcelain-50 px-2.5 py-1 text-xs focus-within:border-philpzo-burgundy focus-within:bg-white"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-vault-muted" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search your files..."
              aria-label="Global file search"
              className="w-36 bg-transparent text-xs text-navy-900 placeholder:text-vault-muted focus:outline-none lg:w-48"
            />
          </form>

          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label="View user profile"
            className="flex items-center gap-2 rounded-lg border border-vault-border bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-porcelain-50"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-philpzo-burgundy text-white">
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="hidden sm:flex flex-col leading-tight">
              <span className="max-w-[140px] truncate text-xs font-semibold text-navy-900">
                {user.full_name}
              </span>
              <span className="max-w-[140px] truncate text-[11px] text-vault-muted">
                {user.email}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            aria-label="Sign out"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-vault-border bg-white px-3 text-xs font-medium text-navy-900 transition-colors hover:bg-porcelain-100 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
