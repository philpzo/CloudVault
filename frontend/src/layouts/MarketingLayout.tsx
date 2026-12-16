import { useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { VaultAmbientVFX } from "@/components/common/VaultAmbientVFX";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";

const NAV_LINKS = [
  { href: "#features", label: "Inside the Vault" },
  { href: "#sharing-modes", label: "Sharing Controls" },
  { href: "#how-it-works", label: "Workflow" },
  { href: "#about-philpzo", label: "PHILPZO" },
] as const;

export function MarketingLayout() {
  const { isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="relative flex min-h-screen flex-col bg-[#FCFBF8] text-vault-ink dark:bg-[#0C0A0C]">
      <VaultAmbientVFX variant="landing" />
      <header className="sticky top-0 z-40 border-b border-vault-border/25 bg-[#FCFBF8]/80 backdrop-blur-md dark:border-[#30252E]/50 dark:bg-[#0C0A0C]/80">
        <div className="mx-auto max-w-6xl px-3 sm:px-6">
          <div className="flex h-14 items-center justify-between gap-2 sm:h-16 sm:gap-4">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-w-0 items-center gap-2 focus:outline-none"
            >
              <CloudVaultLogo size="md" />
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 rounded-full bg-porcelain-50/75 p-1 text-xs font-medium text-vault-body dark:bg-[#161116]/75 md:flex"
            >
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-white hover:text-philpzo-burgundy dark:hover:bg-[#231B22] dark:hover:text-philpzo-gold"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              <ScreenTypeSelector variant="compact" />

              {isAuthenticated ? (
                <Link to="/app" className="hidden sm:inline-flex">
                  <Button size="sm" variant="primary" className="rounded-full px-4">
                    Open Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/login" className="hidden sm:inline-flex">
                    <Button size="sm" variant="outline" className="rounded-full px-4">
                      Sign In
                    </Button>
                  </Link>
                  <Link to="/register">
                    <Button
                      size="sm"
                      variant="primary"
                      className="rounded-full bg-philpzo-burgundy px-3 text-white hover:bg-philpzo-burgundy-dark dark:bg-philpzo-gold dark:text-[#181316] dark:hover:bg-[#E2B85C] sm:px-4"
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
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-vault-border bg-[#FCFBF8] text-vault-ink hover:bg-porcelain-100 dark:border-[#30252E] dark:bg-[#161116] dark:text-[#F4EFE6] dark:hover:bg-[#231B22] md:hidden"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen ? (
            <div className="border-t border-vault-border/80 px-4 py-4 dark:border-[#30252E] md:hidden">
              <nav
                aria-label="Mobile navigation"
                className="flex flex-col space-y-1 text-sm font-medium text-vault-body"
              >
                {NAV_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2 transition-colors hover:bg-porcelain-100 hover:text-vault-ink dark:hover:bg-[#1E171D] dark:hover:text-[#F4EFE6]"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>

              <div className="mt-4 space-y-3 border-t border-vault-border/80 pt-4 dark:border-[#30252E]">
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-vault-muted">
                    Screen Type
                  </p>
                  <ScreenTypeSelector variant="segmented" />
                </div>

                <div className="flex flex-col gap-2 sm:hidden">
                  {isAuthenticated ? (
                    <Link to="/app" onClick={() => setMobileMenuOpen(false)}>
                      <Button size="md" variant="primary" className="w-full rounded-xl">
                        Open Workspace
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                        <Button size="md" variant="outline" className="w-full rounded-xl">
                          Sign In
                        </Button>
                      </Link>
                      <Link to="/register" onClick={() => setMobileMenuOpen(false)}>
                        <Button
                          size="md"
                          variant="primary"
                          className="w-full rounded-xl bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark dark:bg-philpzo-gold dark:text-[#181316]"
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
        </div>
      </header>

      <main className="relative z-10 -mt-[4.75rem] flex-1 pt-[4.75rem]">
        <Outlet />
      </main>

      <footer className="relative z-10 border-t border-vault-border/30 bg-philpzo-ivory-light/85 backdrop-blur-sm dark:border-[#30252E]/50 dark:bg-[#100D10]/90">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-md space-y-3">
              <CloudVaultLogo size="sm" />
              <p className="text-xs font-semibold tracking-wide text-philpzo-burgundy dark:text-[#E5A4BC]">
                CloudVault — A product by PHILPZO
              </p>
              <p className="text-xs leading-relaxed text-vault-body">
                Private cloud file storage and controlled sharing built for individuals and teams who value clarity, ownership, and strict access control.
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-vault-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-philpzo-burgundy dark:text-philpzo-gold" />
                THINK BEYOND. CREATE BEYOND. · Founded by Sujan S
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 text-xs sm:grid-cols-3">
              <div className="space-y-2.5">
                <p className="font-semibold text-vault-ink">Product</p>
                <ul className="space-y-2 text-vault-body">
                  <li>
                    <a
                      href="#features"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Inside the Vault
                    </a>
                  </li>
                  <li>
                    <a
                      href="#sharing-modes"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      View Only &amp; Download
                    </a>
                  </li>
                  <li>
                    <a
                      href="#previews"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Supported Previews
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <p className="font-semibold text-vault-ink">Workspace</p>
                <ul className="space-y-2 text-vault-body">
                  <li>
                    <Link
                      to="/app"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Overview
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/files"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      My Files
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/shared-with-me"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Shared With Me
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <p className="font-semibold text-vault-ink">Account</p>
                <ul className="space-y-2 text-vault-body">
                  <li>
                    <Link
                      to="/login"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/register"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Create Account
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/help"
                      className="hover:text-philpzo-burgundy dark:hover:text-philpzo-gold"
                    >
                      Help &amp; Support
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-philpzo-burgundy/15 pt-6 text-xs text-vault-muted dark:border-[#30252E] sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} PHILPZO · CloudVault</span>
            <span>Proprietor: Sujan S · Engineered for secure cloud collaboration</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
