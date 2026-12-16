import { useState, type FormEvent } from "react";
import { LogOut, Menu, Search, User, X } from "lucide-react";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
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
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    onGlobalSearch?.(searchValue);
    setMobileSearchOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-vault-border bg-white/95 backdrop-blur-sm dark:bg-slate-900/95">
      <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-vault-border bg-white text-navy-900 hover:bg-porcelain-100 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-semibold tracking-tight text-navy-900 dark:text-slate-100 sm:text-lg">
              {pageTitle}
            </h1>
            <p className="hidden truncate text-xs text-vault-muted sm:block">
              {pageSubtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <form
            onSubmit={handleSearchSubmit}
            className="hidden items-center gap-2 rounded-lg border border-vault-border bg-porcelain-50 px-2.5 py-1 text-xs focus-within:border-philpzo-burgundy focus-within:bg-white dark:focus-within:border-philpzo-gold dark:focus-within:bg-slate-900 md:flex"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-vault-muted" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search your files..."
              aria-label="Global file search"
              className="w-36 bg-transparent text-xs text-navy-900 placeholder:text-vault-muted focus:outline-none dark:text-slate-100 lg:w-48"
            />
          </form>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            aria-label={mobileSearchOpen ? "Close file search" : "Search files"}
            aria-expanded={mobileSearchOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vault-border bg-white text-navy-900 hover:bg-porcelain-100 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 md:hidden"
          >
            {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </button>

          <ScreenTypeSelector variant="compact" />

          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label="View user profile"
            className="flex h-9 items-center gap-2 rounded-lg border border-vault-border bg-white px-2 transition-colors hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800 sm:px-2.5"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-philpzo-burgundy text-white sm:h-7 sm:w-7">
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="hidden flex-col text-left leading-tight sm:flex">
              <span className="max-w-[140px] truncate text-xs font-semibold text-navy-900 dark:text-slate-100">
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-vault-border bg-white px-2.5 text-xs font-medium text-navy-900 transition-colors hover:bg-porcelain-100 disabled:opacity-60 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 sm:px-3"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </div>

      {mobileSearchOpen ? (
        <div className="border-t border-vault-border bg-porcelain-50 px-3 py-2.5 md:hidden">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-vault-muted" />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Search your files..."
                aria-label="Mobile file search"
                className="h-9 w-full rounded-lg border border-vault-border bg-white pl-8 pr-3 text-sm text-navy-900 placeholder:text-vault-muted focus:border-philpzo-burgundy focus:outline-none dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-9 shrink-0 items-center rounded-lg bg-philpzo-burgundy px-3.5 text-xs font-semibold text-white hover:bg-philpzo-burgundy-dark"
            >
              Go
            </button>
          </form>
        </div>
      ) : null}
    </header>
  );
}
