import { Outlet, Link } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";

export function MarketingLayout() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-white text-vault-ink">
      <header className="sticky top-0 z-40 border-b border-vault-border bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 focus:outline-none">
            <CloudVaultLogo size="md" />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-sm font-medium text-vault-body md:flex"
          >
            <a href="#features" className="transition-colors hover:text-philpzo-burgundy">
              Features
            </a>
            <a href="#sharing-modes" className="transition-colors hover:text-philpzo-burgundy">
              Sharing Controls
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-philpzo-burgundy">
              How It Works
            </a>
            <a href="#about-philpzo" className="transition-colors hover:text-philpzo-burgundy">
              PHILPZO
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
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
                  <Button
                    size="sm"
                    variant="primary"
                    className="bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark"
                  >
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
        <Outlet />
      </main>

      <footer className="border-t border-vault-border bg-philpzo-ivory-light">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-md space-y-2.5">
              <CloudVaultLogo size="sm" />
              <p className="text-xs font-semibold tracking-wide text-philpzo-burgundy">
                CloudVault — A product by PHILPZO
              </p>
              <p className="text-xs leading-relaxed text-philpzo-charcoal/80">
                Private cloud file storage and controlled sharing built for individuals and teams who value clarity and access control.
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-philpzo-charcoal">
                <ShieldCheck className="h-3.5 w-3.5 text-philpzo-burgundy" />
                THINK BEYOND. CREATE BEYOND. · Founded by Sujan S
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 text-xs sm:grid-cols-3">
              <div className="space-y-2">
                <p className="font-semibold text-navy-900">Product</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <a href="#features" className="hover:text-philpzo-burgundy">
                      Features
                    </a>
                  </li>
                  <li>
                    <a href="#sharing-modes" className="hover:text-philpzo-burgundy">
                      View Only &amp; Download
                    </a>
                  </li>
                  <li>
                    <a href="#previews" className="hover:text-philpzo-burgundy">
                      Supported Previews
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-navy-900">Workspace</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <Link to="/app" className="hover:text-philpzo-burgundy">
                      Overview
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/files" className="hover:text-philpzo-burgundy">
                      My Files
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/shared-with-me" className="hover:text-philpzo-burgundy">
                      Shared With Me
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-navy-900">Account</p>
                <ul className="space-y-1.5 text-vault-body">
                  <li>
                    <Link to="/login" className="hover:text-philpzo-burgundy">
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="hover:text-philpzo-burgundy">
                      Create Account
                    </Link>
                  </li>
                  <li>
                    <Link to="/app/help" className="hover:text-philpzo-burgundy">
                      Help &amp; Support
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-philpzo-ivory pt-6 text-[11px] text-philpzo-charcoal/75">
            <span>© {new Date().getFullYear()} PHILPZO · CloudVault. All rights reserved.</span>
            <span>Proprietor: Sujan S</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
