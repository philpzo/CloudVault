import { useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";

export function MarketingLayout() {
  const { isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-white text-vault-ink dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-vault-border bg-white/95 backdrop-blur-sm dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-w-0 items-center gap-2 focus:outline-none"
          >
            <CloudVaultLogo size="md" />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-sm font-medium text-vault-body md:flex"
          >
            <a
              href="#features"
              className="transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
            >
              Features
            </a>
            <a
              href="#sharing-modes"
              className="transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
            >
              Sharing Controls
            </a>
            <a
              href="#how-it-works"
              className="transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
            >
              How It Works
            </a>
            <a
              href="#about-philpzo"
              className="transition-colors hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
            >
              PHILPZO
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <ScreenTypeSelector variant="compact" />

            {isAuthenticated ? (
              <Link to="/app" className="hidden sm:inline-flex">
                <Button size="sm" variant="primary">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:inline-flex">
                  <Button size="sm" variant="outline">
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button
                    size="sm"
                    variant="primary"
                    className="bg-philpzo-burgundy px-2.5 text-white hover:bg-philpzo-burgundy-dark dark:bg-philpzo-burgundy dark:hover:bg-philpzo-burgundy-dark sm:px-3"
                  >
                    <span className="sm:hidden">Start</span>
                    <span className="hidden sm:inline">Get Started</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vault-border bg-white text-navy-900 hover:bg-porcelain-100 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-vault-border bg-white px-4 py-4 dark:bg-slate-950 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col space-y-2 text-sm font-medium text-vault-body">
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100"
              >
                Features
              </a>
              <a
                href="#sharing-modes"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100"
              >
                Sharing Controls
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100"
              >
                How It Works
              </a>
              <a
                href="#about-philpzo"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100"
              >
                About PHILPZO
              </a>
            </nav>

            <div className="mt-4 space-y-3 border-t border-vault-border pt-4">
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-vault-muted">
                  Screen Type
                </p>
                <ScreenTypeSelector variant="segmented" />
              </div>

              <div className="flex flex-col gap-2 sm:hidden">
                {isAuthenticated ? (
                  <Link to="/app" onClick={() => setMobileMenuOpen(false)}>
                    <Button size="md" variant="primary" className="w-full">
                      Open Workspace
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                      <Button size="md" variant="outline" className="w-full">
                        Sign In
                      </Button>
                    </Link>
                    <Link to="/register" onClick={() => setMobileMenuOpen(false)}>
                      <Button
                        size="md"
                        variant="primary"
                        className="w-full bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark dark:bg-philpzo-burgundy"
                      >
                        Get Started
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-vault-border bg-philpzo-ivory-light">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-md space-y-2.5">
              <CloudVaultLogo size="sm" />
              <p className="text-xs font-semibold tracking-wide text-philpzo-burgundy dark:text-[#E5A4BC]">
                CloudVault — A product by PHILPZO
              </p>
              <p className="text-xs leading-relaxed text-philpzo-charcoal/80 dark:text-vault-body">
                Private cloud file storage and controlled sharing built for individuals and teams who value clarity and access control.
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-philpzo-charcoal dark:text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-philpzo-burgundy dark:text-philpzo-gold" />
                THINK BEYOND. CREATE BEYOND. · Founded by Sujan S
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 text-xs sm:grid-cols-3">
              <div className="space-y-2">
                <p className="font-semibold text-navy-900 dark:text-slate-100">Product</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <a href="#features" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Features
                    </a>
                  </li>
                  <li>
                    <a href="#sharing-modes" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      View Only &amp; Download
                    </a>
                  </li>
                  <li>
                    <a href="#previews" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Supported Previews
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-navy-900 dark:text-slate-100">Workspace</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <Link to="/app" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Overview
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/files" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      My Files
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/shared-with-me" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Shared With Me
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-navy-900 dark:text-slate-100">Account</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <Link to="/login" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Create Account
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/help" className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold">
                      Help &amp; Support
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-philpzo-burgundy/15 pt-6 text-xs text-vault-muted dark:border-vault-border sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} PHILPZO · CloudVault</span>
            <span>Proprietor: Sujan S · Engineered for secure cloud collaboration</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
