import { Link, useOutletContext } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  FileLock2,
  FolderTree,
  HardDrive,
  KeyRound,
  Link2Off,
  Search,
  Server,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import type { HealthConnectionState } from "@/types/api";

interface MarketingContext {
  healthState: HealthConnectionState;
  refreshHealth: () => void;
}

const FEATURES = [
  {
    icon: FileLock2,
    title: "Private Encrypted Storage",
    description:
      "Objects are stored in a strictly private S3-compatible bucket with zero anonymous access and future envelope encryption.",
  },
  {
    icon: FolderTree,
    title: "Structured Folder Hierarchies",
    description:
      "Organize workspaces into clear directory trees with granular ownership and policy boundaries per folder.",
  },
  {
    icon: Search,
    title: "Fast Metadata Search",
    description:
      "Filter across documents, media, archives, and configuration artifacts using indexed PostgreSQL metadata.",
  },
  {
    icon: Link2Off,
    title: "Expiring & Revocable Links",
    description:
      "Issue time-bounded share tokens with read or download scopes and revoke compromised links immediately.",
  },
  {
    icon: Activity,
    title: "Verifiable Audit Timeline",
    description:
      "Track uploads, access events, share issuances, and security changes with request-correlated telemetry.",
  },
  {
    icon: BarChart3,
    title: "Storage & Quota Analytics",
    description:
      "Monitor vault utilization across file categories, active share footprints, and regional storage readiness.",
  },
] as const;

const SECURITY_PILLARS = [
  {
    icon: Shield,
    title: "Zero-Trust Authorization",
    detail:
      "Every file operation, folder lookup, and share resolution is verified explicitly rather than trusting network location.",
  },
  {
    icon: KeyRound,
    title: "Private Bucket Isolation",
    detail:
      "Local MinIO provisioning enforces anonymous access = none on cloudvault-private from initial bootstrap.",
  },
  {
    icon: ShieldAlert,
    title: "Cryptographic Key Roadmap",
    detail:
      "Designed with an adapter boundary so local development transitions cleanly to AWS S3 and AWS KMS in later modules.",
  },
] as const;

export function LandingPage() {
  const context = useOutletContext<MarketingContext | undefined>();
  const healthState = context?.healthState ?? "checking";
  const { isAuthenticated } = useAuth();

  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-vault-border bg-white">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12 lg:items-center lg:px-8">
          <div className="lg:col-span-7">
            <Badge variant="accent" className="mb-4">
              Module 5 • Zero-Trust Authorization &amp; Security Enforcement
            </Badge>

            <h1 className="text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl lg:text-[2.65rem] lg:leading-[1.15]">
              CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System
            </h1>

            <p className="mt-4 text-lg font-medium text-electric-600">
              Your Files. Your Control. Your Secure Cloud.
            </p>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-vault-body">
              A full-stack cloud storage platform engineered for private object isolation,
              expiring and revocable sharing links, verifiable audit trails, and seamless
              local-to-AWS serverless parity.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <Link to="/app">
                  <Button size="lg" variant="primary">
                    Open Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/register">
                    <Button size="lg" variant="primary">
                      Create Account
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button size="lg" variant="outline">
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
              <a href="#architecture">
                <Button size="lg" variant="ghost">
                  Inspect Architecture
                </Button>
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-vault-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-electric-600" />
                React + TypeScript + Tailwind
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-electric-600" />
                FastAPI + SQLAlchemy Core
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-electric-600" />
                PostgreSQL • MinIO • Redis
              </span>
            </div>
          </div>

          {/* Right Architecture Telemetry Summary Panel */}
          <div className="lg:col-span-5">
            <Card className="overflow-hidden border-vault-border bg-porcelain-50">
              <div className="flex items-center justify-between border-b border-vault-border bg-navy-900 px-5 py-3.5 text-white">
                <div>
                  <p className="text-xs font-semibold tracking-wide">
                    Local Foundation Status
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Module 1 Runtime &amp; Service Topology
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-navy-800 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      healthState === "online"
                        ? "bg-emerald-400"
                        : healthState === "checking"
                          ? "bg-electric-500 animate-pulse"
                          : "bg-amber-400"
                    }`}
                  />
                  {healthState === "online"
                    ? "Backend Online"
                    : healthState === "checking"
                      ? "Checking API"
                      : "Backend Offline"}
                </span>
              </div>

              <CardContent className="space-y-3 p-5">
                <div className="rounded-lg border border-vault-border bg-white p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-navy-900">
                      FastAPI Health Endpoint
                    </span>
                    <code className="rounded bg-porcelain-100 px-1.5 py-0.5 font-mono text-[11px] text-electric-700">
                      GET /api/v1/health
                    </code>
                  </div>
                  <p className="mt-1.5 text-xs text-vault-muted">
                    CORS-enabled API v1 foundation with structured JSON logging and Swagger docs.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-lg border border-vault-border bg-white p-3">
                    <Database className="h-4 w-4 text-navy-800" />
                    <p className="mt-2 text-xs font-semibold text-navy-900">PostgreSQL</p>
                    <p className="text-[11px] text-vault-muted">Port 5432</p>
                  </div>
                  <div className="rounded-lg border border-vault-border bg-white p-3">
                    <HardDrive className="h-4 w-4 text-electric-600" />
                    <p className="mt-2 text-xs font-semibold text-navy-900">MinIO S3</p>
                    <p className="text-[11px] text-vault-muted">Private Bucket</p>
                  </div>
                  <div className="rounded-lg border border-vault-border bg-white p-3">
                    <Server className="h-4 w-4 text-indigo-600" />
                    <p className="mt-2 text-xs font-semibold text-navy-900">Redis 7</p>
                    <p className="text-[11px] text-vault-muted">Port 6379</p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-vault-border bg-white px-3.5 py-2.5 text-xs">
                  <span className="text-vault-muted">Interactive Shell Pages</span>
                  <Link
                    to="/app"
                    className="font-semibold text-electric-600 hover:text-electric-700"
                  >
                    6 Workspace Views →
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Feature Overview */}
      <section id="features" className="bg-porcelain-50 py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-electric-600">
              Platform Capabilities
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              Built for controlled cloud storage from day one
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-vault-body sm:text-base">
              Module 1 establishes the complete visual system and workspace navigation across all
              planned CloudVault domains while keeping backend boundaries strictly modular.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <Card key={feature.title} className="transition-colors hover:border-slate-300">
                  <CardContent className="p-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-vault-border bg-porcelain-100 text-navy-900">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-navy-900">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-vault-muted">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Security Highlights */}
      <section id="security" className="border-y border-vault-border bg-navy-900 py-16 text-white md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <Badge variant="navy" className="border-navy-700 bg-navy-800 text-electric-100">
                Zero-Trust Security Model
              </Badge>
              <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
                Private by default, verifiable by design
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                CloudVault avoids implicit trust. Object storage buckets have no public access,
                configuration separates secrets from source code, and every API request receives a
                traceable correlation ID.
              </p>
              <div className="mt-6">
                <Link to="/app/security">
                  <Button variant="accent" size="md">
                    Inspect Security Shell
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid gap-4 lg:col-span-7">
              {SECURITY_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="flex gap-4 rounded-xl border border-navy-700 bg-navy-800/70 p-5"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-electric-100 border border-navy-700">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{pillar.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-300">
                        {pillar.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Local-First Architecture Summary */}
      <section id="architecture" className="bg-white py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-vault-border bg-porcelain-50 p-6 sm:p-10">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-electric-600">
                  Local-First Engineering
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900">
                  Ready for local development before AWS deployment
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-vault-body">
                  PostgreSQL, MinIO S3-compatible object storage, and Redis run locally inside
                  Docker Compose with persistent volumes and health checks. AWS S3 and AWS KMS
                  integrations will plug into the backend adapter layer in subsequent modules.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/app">
                  <Button variant="primary" size="lg">
                    Launch App Shell
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
