import { Outlet, Link } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { BackendHealthBadge } from "@/components/common/BackendHealthBadge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";
import { useHealthStatus } from "@/hooks/useHealthStatus";

export function MarketingLayout() {
  const { state, refresh } = useHealthStatus();
  const { isAuthenticated } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-white text-vault-ink">
      <header className="sticky top-0 z-40 border-b border-vault-border bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="focus:outline-none">
            <CloudVaultLogo size="md" />
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 text-sm font-medium text-vault-body md:flex">
            <a href="#features" className="transition-colors hover:text-navy-900">
              Features
            </a>
            <a href="#security" className="transition-colors hover:text-navy-900">
              Security
            </a>
            <a href="#architecture" className="transition-colors hover:text-navy-900">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden sm:block">
              <BackendHealthBadge state={state} onRefresh={refresh} compact />
            </div>
            {isAuthenticated ? (
              <Link to="/app">
                <Button size="sm" variant="primary">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button size="sm" variant="outline">
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm" variant="primary">
                    Get Started
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet context={{ healthState: state, refreshHealth: refresh }} />
      </main>

      <footer className="border-t border-vault-border bg-porcelain-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="space-y-2">
            <CloudVaultLogo size="sm" />
            <p className="text-xs text-vault-muted">
              CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System.
            </p>
            <p className="inline-flex items-center gap-1.5 text-xs text-vault-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-electric-600" />
              Your Files. Your Control. Your Secure Cloud.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-vault-body">
            <Link to="/app" className="hover:text-navy-900">
              Dashboard
            </Link>
            <Link to="/app/files" className="hover:text-navy-900">
              Files
            </Link>
            <Link to="/app/folders" className="hover:text-navy-900">
              Folders
            </Link>
            <Link to="/app/sharing" className="hover:text-navy-900">
              Sharing
            </Link>
            <Link to="/app/activity" className="hover:text-navy-900">
              Activity
            </Link>
            <Link to="/app/security" className="hover:text-navy-900">
              Security
            </Link>
          </div>

          <div className="text-xs text-vault-muted lg:text-right">
            <p>Module 2 — Database Foundation &amp; User Authentication</p>
            <p className="mt-0.5">Developer: Sujan S • Local-First Edition</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
