import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderLock,
  FolderTree,
  Image,
  KeyRound,
  Link2Off,
  Lock,
  Monitor,
  Moon,
  Presentation,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  UploadCloud,
  Users,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { VaultHero3D } from "@/components/marketing/VaultHero3D";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/utils/cn";

type VaultTabId = "explorer" | "viewer" | "hierarchy";

const VAULT_TABS: Array<{ id: VaultTabId; label: string; badge: string }> = [
  { id: "explorer", label: "File Explorer", badge: "Private Workspace" },
  { id: "viewer", label: "Protected Viewer (15m)", badge: "Watermarked" },
  { id: "hierarchy", label: "Folder Hierarchy", badge: "Access Tree" },
];

const STORAGE_FEATURES = [
  {
    icon: UploadCloud,
    title: "Fast Private Uploads",
    description:
      "Drop documents, photos, decks, and archives directly into your isolated workspace with real-time quota tracking.",
  },
  {
    icon: FolderTree,
    title: "Structured Folder Organization",
    description:
      "Build nested folder trees with crisp breadcrumbs, one-click star bookmarks, Trash recovery, and safe move controls.",
  },
  {
    icon: Search,
    title: "Instant File Discovery",
    description:
      "Search across names, file types, starred items, and recent uploads so critical client assets are never buried.",
  },
  {
    icon: Users,
    title: "Recipient-Verified Sharing",
    description:
      "Invite collaborators by email so shared files and folders land automatically in their Shared With Me workspace.",
  },
  {
    icon: Link2Off,
    title: "Immediate Revocation",
    description:
      "Revoke access for any shared file or folder in a single click—blocked everywhere on the very next request.",
  },
  {
    icon: FolderLock,
    title: "Protected In-App Viewer",
    description:
      "Preview images, PDFs, Office files, and videos inside CloudVault with dynamic recipient watermarks and view timers.",
  },
] as const;

const STEPS = [
  {
    step: "01",
    title: "Create Your Private Vault",
    description:
      "Sign up with your email or Google account. Your storage quota and personal folders are isolated to your verified identity.",
  },
  {
    step: "02",
    title: "Upload & Organize",
    description:
      "Drop files into folders, star priorities, and monitor storage usage by category from a clear workspace.",
  },
  {
    step: "03",
    title: "Choose Permission Mode",
    description:
      "Select View Only (15-minute protected window on first open) or View & Download for authorized recipients.",
  },
  {
    step: "04",
    title: "Stay in Complete Control",
    description:
      "Track access events, manage active shares, and revoke any recipient link immediately whenever work wraps up.",
  },
] as const;

const PREVIEW_FORMATS = [
  { icon: Image, label: "Images", formats: "PNG, JPEG, WebP (Watermarked)" },
  { icon: FileText, label: "PDF & Text", formats: "PDF, TXT, CSV, JSON, MD" },
  { icon: FileText, label: "Word Docs", formats: "DOCX Clean Reader" },
  { icon: FileSpreadsheet, label: "Spreadsheets", formats: "XLSX Table Preview" },
  { icon: Presentation, label: "Presentations", formats: "PPTX Slide Outline" },
  { icon: Video, label: "Video Clips", formats: "MP4 & WebM Inline Player" },
] as const;

function InsideTheVaultStage() {
  const [activeTab, setActiveTab] = useState<VaultTabId>("explorer");

  return (
    <div className="mt-10 overflow-hidden rounded-2xl border border-vault-border bg-[#FCFBF8] shadow-elevated dark:border-[#30252E] dark:bg-[#130F13]">
      {/* Stage Top Bar & Tabs */}
      <div className="flex flex-col justify-between gap-3 border-b border-vault-border bg-porcelain-50/90 px-4 py-3.5 dark:border-[#30252E] dark:bg-[#191318] sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-philpzo-burgundy dark:bg-philpzo-gold" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-vault-muted">
            Inside the Vault
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Inside the Vault workspace previews"
          className="inline-flex flex-wrap gap-1.5 rounded-xl border border-vault-border/80 bg-white/80 p-1 dark:border-[#30252E] dark:bg-[#100C10]"
        >
          {VAULT_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  selected
                    ? "bg-philpzo-burgundy text-white shadow-subtle dark:bg-philpzo-gold dark:text-[#181316]"
                    : "text-vault-body hover:bg-porcelain-100 hover:text-vault-ink dark:hover:bg-[#231B22]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage Viewport */}
      <div className="p-4 sm:p-6 lg:p-8">
        {activeTab === "explorer" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-5">
              <Badge variant="neutral">Private Workspace</Badge>
              <h3 className="font-display text-xl font-bold text-vault-ink sm:text-2xl">
                Organized by folder, searchable in milliseconds.
              </h3>
              <p className="text-sm leading-relaxed text-vault-body">
                Keep personal documents, client deliverables, and media separated in clean folders with star bookmarks, category breakdown, and instant quota visibility.
              </p>
              <ul className="space-y-2 text-xs text-vault-body">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                  <span>Direct drag-and-drop uploads with automatic MIME verification</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                  <span>Trash recovery and non-destructive move controls</span>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-vault-border bg-white p-4 shadow-card dark:border-[#30252E] dark:bg-[#191419] lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vault-border/70 pb-3 dark:border-[#30252E]">
                <div className="flex items-center gap-2 rounded-lg border border-vault-border bg-porcelain-50 px-3 py-1.5 text-xs text-vault-muted dark:border-[#30252E] dark:bg-[#120E12]">
                  <Search className="h-3.5 w-3.5" />
                  <span>Search files &amp; folders...</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-philpzo-burgundy px-3 py-1.5 text-xs font-medium text-white dark:bg-philpzo-gold dark:text-[#181316]">
                  <UploadCloud className="h-3.5 w-3.5" />
                  Upload File
                </span>
              </div>

              <div className="mt-3 divide-y divide-vault-border/60 dark:divide-[#30252E]">
                {[
                  {
                    name: "Q4-Client-Brief.pdf",
                    meta: "PDF · 2.4 MB · View Only (15m)",
                    starred: true,
                    mode: "Protected",
                  },
                  {
                    name: "Architecture-Spec.docx",
                    meta: "DOCX · 840 KB · Private",
                    starred: false,
                    mode: "Private",
                  },
                  {
                    name: "Product-Launch-Cut.mp4",
                    meta: "Video · 18.2 MB · View & Download",
                    starred: true,
                    mode: "Shared",
                  },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-philpzo-ivory-light text-philpzo-burgundy dark:bg-[#251B22] dark:text-philpzo-gold">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-vault-ink">{row.name}</p>
                        <p className="truncate text-[11px] text-vault-muted">{row.meta}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {row.starred ? (
                        <Star className="h-3.5 w-3.5 fill-philpzo-gold text-philpzo-gold" />
                      ) : null}
                      <Badge variant={row.mode === "Protected" ? "warning" : "neutral"}>
                        {row.mode}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {activeTab === "viewer" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-5">
              <Badge variant="warning">15-Minute Protected Session</Badge>
              <h3 className="font-display text-xl font-bold text-vault-ink sm:text-2xl">
                Inspect sensitive files without exposing local copies.
              </h3>
              <p className="text-sm leading-relaxed text-vault-body">
                When a recipient opens a View Only share, CloudVault starts an independent 15-minute session, renders the document inside the browser, and overlays their verified identity watermark.
              </p>
              <ul className="space-y-2 text-xs text-vault-body">
                <li className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                  <span>Session timer begins on first open per recipient</span>
                </li>
                <li className="flex items-center gap-2">
                  <Link2Off className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                  <span>Direct download endpoints blocked server-side</span>
                </li>
              </ul>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-philpzo-gold/40 bg-[#181216] p-4 text-white shadow-vault-3d lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 text-xs">
                <span className="font-semibold text-white">Q4-Client-Brief.pdf</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] text-amber-200">
                    <Clock className="h-3 w-3" />
                    14:42 left
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-slate-300">
                    <Lock className="h-3 w-3 text-philpzo-gold" />
                    Download Disabled
                  </span>
                </div>
              </div>

              <div className="relative mt-4 rounded-lg border border-white/10 bg-[#FCFBF8] p-6 text-[#181316]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                >
                  <p className="-rotate-12 select-none font-mono text-xs font-semibold tracking-widest text-philpzo-burgundy/20 sm:text-sm">
                    client@company.com · VIEW ONLY · CLOUDVAULT
                  </p>
                </div>
                <div className="relative space-y-2.5">
                  <p className="font-serif text-lg font-semibold italic text-philpzo-burgundy">
                    Executive Summary — Confidential Draft
                  </p>
                  <div className="h-2.5 w-11/12 rounded bg-porcelain-200" />
                  <div className="h-2.5 w-9/12 rounded bg-porcelain-200" />
                  <div className="h-2.5 w-10/12 rounded bg-porcelain-200" />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {activeTab === "hierarchy" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-5">
              <Badge variant="accent">Folder-Level Governance</Badge>
              <h3 className="font-display text-xl font-bold text-vault-ink sm:text-2xl">
                Share an entire folder tree and revoke it in one click.
              </h3>
              <p className="text-sm leading-relaxed text-vault-body">
                Organize multi-file deliverables in nested folders. Shared folders appear automatically in each verified recipient&apos;s Shared With Me workspace until you revoke access.
              </p>
              <ul className="space-y-2 text-xs text-vault-body">
                <li className="flex items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                  <span>Recipient-verified access tied to authenticated accounts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Shield className="h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                  <span>Revocation takes effect immediately on the next request</span>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-vault-border bg-white p-4 shadow-card dark:border-[#30252E] dark:bg-[#191419] lg:col-span-7">
              <div className="flex items-center gap-1.5 border-b border-vault-border/70 pb-3 text-xs text-vault-muted dark:border-[#30252E]">
                <Folder className="h-3.5 w-3.5 text-philpzo-burgundy dark:text-philpzo-gold" />
                <span>My Vault</span>
                <ChevronRight className="h-3.5 w-3.5" />
                <span>Client Projects</span>
                <ChevronRight className="h-3.5 w-3.5" />
                <span className="font-semibold text-vault-ink">Design-Deliverables</span>
              </div>

              <div className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-vault-border/80 bg-porcelain-50/70 px-3.5 py-2.5 dark:border-[#30252E] dark:bg-[#120E12]">
                  <div className="flex items-center gap-2.5">
                    <FolderLock className="h-4 w-4 text-electric-600 dark:text-blue-400" />
                    <div>
                      <p className="font-semibold text-vault-ink">Brand-Guidelines-Final</p>
                      <p className="text-[11px] text-vault-muted">
                        Shared with studio@partner.org · View &amp; Download
                      </p>
                    </div>
                  </div>
                  <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                    Revoke
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-vault-border/80 bg-porcelain-50/70 px-3.5 py-2.5 dark:border-[#30252E] dark:bg-[#120E12]">
                  <div className="flex items-center gap-2.5">
                    <FolderLock className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
                    <div>
                      <p className="font-semibold text-vault-ink">Board-Review-2026</p>
                      <p className="text-[11px] text-vault-muted">
                        Shared with legal@company.com · View Only (15m)
                      </p>
                    </div>
                  </div>
                  <Badge variant="warning">15m Window</Badge>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="bg-[#FCFBF8] text-vault-ink dark:bg-[#0C0A0C]">
      {/* 1. Asymmetric Obsidian & Burgundy Architectural Hero */}
      <section className="relative overflow-hidden border-b border-[#2C212A] bg-[#141013] pt-10 text-[#FCFBF8]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_22%,rgba(85,38,58,0.45),transparent_50%),radial-gradient(circle_at_82%_32%,rgba(214,168,75,0.14),transparent_45%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(214,168,75,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(214,168,75,0.14) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />

        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:gap-12 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-24">
          <div className="lg:col-span-7">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-philpzo-gold/30 bg-[#1F171D] px-3.5 py-1.5 text-xs font-medium text-philpzo-gold-soft">
              <Sparkles className="h-3.5 w-3.5 text-philpzo-gold" />
              CloudVault — A product by PHILPZO
            </div>

            <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#FCFBF8] sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]">
              Your Digital Space.{" "}
              <span className="block font-serif text-[1.08em] font-semibold italic text-philpzo-gold">
                Organized. Protected. Connected.
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#D8CFC9] sm:text-lg">
              Store private documents in isolated cloud storage and share files or folders with verified recipients—using{" "}
              <span className="font-semibold text-white">View &amp; Download</span> or{" "}
              <span className="font-semibold text-philpzo-gold">15-minute View Only</span>{" "}
              protected sessions you can revoke anytime.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {isAuthenticated ? (
                <Link to="/app">
                  <Button
                    size="lg"
                    variant="primary"
                    className="rounded-full bg-philpzo-gold px-6 font-semibold text-[#181316] hover:bg-[#E2B85C] dark:bg-philpzo-gold dark:text-[#181316]"
                  >
                    Open Your Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/register">
                    <Button
                      size="lg"
                      variant="primary"
                      className="rounded-full bg-philpzo-gold px-6 font-semibold text-[#181316] hover:bg-[#E2B85C] dark:bg-philpzo-gold dark:text-[#181316]"
                    >
                      Get Started Free
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button
                      size="lg"
                      variant="outline"
                      className="rounded-full border-white/25 bg-white/5 px-6 text-white hover:bg-white/10 dark:border-white/25 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
                    >
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
            </div>

            <div className="mt-10 grid grid-cols-1 gap-3 border-t border-white/10 pt-6 text-xs text-[#CFC5BF] sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-gold" />
                <span>Private access by default</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-gold" />
                <span>Independent 15-min View Only</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-gold" />
                <span>Instant link revocation</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <VaultHero3D />
          </div>
        </div>
      </section>

      {/* 2. Product Intro + Interactive "Inside the Vault" Stage */}
      <section id="features" className="border-b border-vault-border py-16 md:py-24 dark:border-[#30252E]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-philpzo-burgundy dark:text-philpzo-gold">
                Architectural Storage
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-vault-ink sm:text-3xl lg:text-4xl">
                CloudVault — Secure Cloud Storage &amp; Controlled File Sharing
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-vault-body lg:col-span-5">
              Unlike public drive links that keep circulating after a project ends, CloudVault verifies recipient identity, permission scope, and active status on every single open and download.
            </p>
          </div>

          <InsideTheVaultStage />

          {/* Architectural Capability Index */}
          <div className="mt-14 grid gap-x-8 gap-y-10 border-t border-vault-border pt-12 dark:border-[#30252E] sm:grid-cols-2 lg:grid-cols-3">
            {STORAGE_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="group space-y-2.5">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-philpzo-burgundy/20 bg-philpzo-ivory-light text-philpzo-burgundy transition-colors group-hover:border-philpzo-burgundy/40 dark:border-philpzo-gold/25 dark:bg-[#191318] dark:text-philpzo-gold">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-base font-bold text-vault-ink">
                    {feature.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-vault-muted">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Asymmetric Sharing Blueprint Comparison */}
      <section
        id="sharing-modes"
        className="border-b border-vault-border bg-porcelain-50 py-16 md:py-24 dark:border-[#30252E] dark:bg-[#110D11]"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-philpzo-burgundy dark:text-philpzo-gold">
              Permission Blueprint
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-vault-ink sm:text-3xl">
              Two crystal-clear ways to share{" "}
              <span className="font-serif italic font-semibold text-philpzo-burgundy dark:text-philpzo-gold">
                files and folders
              </span>
            </h2>
            <p className="mt-3 text-sm text-vault-body sm:text-base">
              Choose between time-limited confidential review and verified asset delivery.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-12">
            {/* Primary Blueprint: View Only (7 cols) */}
            <div className="relative overflow-hidden rounded-2xl border border-philpzo-gold/40 bg-[#171216] p-6 text-[#FCFBF8] shadow-vault-3d sm:p-8 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-white">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-philpzo-burgundy text-philpzo-gold">
                    <Lock className="h-4 w-4" />
                  </span>
                  View Only (15-Minute Session)
                </span>
                <Badge variant="warning">Protected</Badge>
              </div>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#D8CFC9]">
                Built for sensitive proposals, legal drafts, and private media that should be inspected inside CloudVault without granting local file copies.
              </p>

              <div className="mt-6 grid gap-3 border-t border-white/10 pt-6 text-sm text-[#EFE8E1] sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Clock className="h-4 w-4 text-philpzo-gold" />
                  <p className="font-semibold text-white">15-Min Window</p>
                  <p className="text-xs leading-relaxed text-[#C2B7B0]">
                    Starts only when each recipient first opens the file.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Eye className="h-4 w-4 text-philpzo-gold" />
                  <p className="font-semibold text-white">Dynamic Watermark</p>
                  <p className="text-xs leading-relaxed text-[#C2B7B0]">
                    Displays verified recipient email and timestamp in-viewer.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Link2Off className="h-4 w-4 text-philpzo-gold" />
                  <p className="font-semibold text-white">Zero Downloads</p>
                  <p className="text-xs leading-relaxed text-[#C2B7B0]">
                    Blocked server-side; sessions expire cleanly after 15m.
                  </p>
                </div>
              </div>
            </div>

            {/* Secondary Blueprint: View & Download (5 cols) */}
            <div className="flex flex-col justify-between rounded-2xl border border-vault-border bg-[#FCFBF8] p-6 shadow-card dark:border-[#30252E] dark:bg-[#191419] sm:p-8 lg:col-span-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-vault-ink">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-500/15 text-electric-600 dark:text-blue-400">
                      <Download className="h-4 w-4" />
                    </span>
                    View &amp; Download
                  </span>
                  <Badge variant="accent">Collaborative</Badge>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-vault-body">
                  Designed for approved deliverables, client assets, and ongoing folder handoffs where verified recipients need original files.
                </p>

                <ul className="mt-6 space-y-3 border-t border-vault-border/80 pt-5 text-sm text-vault-ink dark:border-[#30252E]">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Preserves original file bytes, formatting, and integrity.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Lands directly in the recipient&apos;s Shared With Me workspace.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Shield className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Stays active until you revoke it, with optional expiry.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Four-Stage Horizontal Editorial Workflow */}
      <section id="how-it-works" className="border-b border-vault-border py-16 md:py-24 dark:border-[#30252E]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-philpzo-burgundy dark:text-philpzo-gold">
              Editorial Workflow
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-vault-ink sm:text-3xl">
              How CloudVault works in four clear steps
            </h2>
          </div>

          <div className="relative mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 top-5 hidden h-px bg-vault-border dark:bg-[#30252E] lg:block"
            />
            {STEPS.map((item) => (
              <div key={item.step} className="relative space-y-3">
                <span className="relative z-10 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-philpzo-gold/35 bg-philpzo-burgundy font-mono text-xs font-bold text-philpzo-gold shadow-subtle">
                  {item.step}
                </span>
                <h3 className="font-display text-base font-bold text-vault-ink">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-vault-muted sm:text-sm">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Supported Previews Strip */}
      <section
        id="previews"
        className="border-b border-vault-border bg-porcelain-50 py-14 sm:py-16 dark:border-[#30252E] dark:bg-[#110D11]"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-philpzo-burgundy dark:text-philpzo-gold">
                Built-In Reader
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-vault-ink">
                Supported in-browser protected previews
              </h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-vault-muted sm:text-sm">
              Recipients inspect documents safely inside CloudVault without downloading unverified copies first.
            </p>
          </div>

          <div className="mt-8 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {PREVIEW_FORMATS.map((fmt) => {
              const Icon = fmt.icon;
              return (
                <div
                  key={fmt.label}
                  className="flex items-center gap-3.5 rounded-xl border border-vault-border bg-[#FCFBF8] p-4 dark:border-[#30252E] dark:bg-[#191419]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-philpzo-ivory-light text-philpzo-burgundy dark:bg-[#251B22] dark:text-philpzo-gold">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-vault-ink">{fmt.label}</p>
                    <p className="text-xs text-vault-muted">{fmt.formats}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Light & Dark Theme Highlight */}
      <section className="border-b border-vault-border py-14 sm:py-16 dark:border-[#30252E]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 rounded-2xl border border-vault-border bg-[#FCFBF8] p-6 dark:border-[#30252E] dark:bg-[#151015] sm:p-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-2.5 lg:col-span-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-philpzo-burgundy dark:text-philpzo-gold">
                Adaptive Screen Modes
              </p>
              <h2 className="font-display text-2xl font-bold text-vault-ink">
                Crafted for Porcelain Ivory &amp; Obsidian Dark
              </h2>
              <p className="text-sm leading-relaxed text-vault-body">
                Switch effortlessly between Light, Dark, and System Default from the header. Every surface, watermark, and preview adapts with calibrated contrast.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-6">
              <div className="rounded-xl border border-[#DED5C7] bg-[#FCFBF8] p-4 text-[#181316]">
                <Sun className="h-4 w-4 text-philpzo-burgundy" />
                <p className="mt-2.5 text-xs font-bold">Light Mode</p>
                <p className="mt-1 text-[11px] text-[#6A605C]">Warm porcelain ivory</p>
              </div>
              <div className="rounded-xl border border-[#30252E] bg-[#141013] p-4 text-[#F4EFE6]">
                <Moon className="h-4 w-4 text-philpzo-gold" />
                <p className="mt-2.5 text-xs font-bold">Dark Mode</p>
                <p className="mt-1 text-[11px] text-[#A2969C]">Obsidian &amp; antique gold</p>
              </div>
              <div className="rounded-xl border border-vault-border bg-porcelain-100 p-4 text-vault-ink dark:border-[#30252E] dark:bg-[#1E171D]">
                <Monitor className="h-4 w-4 text-electric-600 dark:text-blue-400" />
                <p className="mt-2.5 text-xs font-bold">System Default</p>
                <p className="mt-1 text-[11px] text-vault-muted">Syncs with OS</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. About PHILPZO & Final CTA */}
      <section id="about-philpzo" className="py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-2xl border border-philpzo-gold/30 bg-[#141013] text-white shadow-vault-3d">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(85,38,58,0.55),transparent_52%),radial-gradient(circle_at_15%_85%,rgba(214,168,75,0.14),transparent_48%)]"
            />
            <div className="relative grid gap-8 p-6 sm:p-10 md:p-12 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-philpzo-gold">
                  THINK BEYOND. CREATE BEYOND.
                </p>
                <h2 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  About PHILPZO
                </h2>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#E6DDD6] sm:text-base">
                  CloudVault is designed, built, and owned by{" "}
                  <span className="font-semibold text-white">PHILPZO</span>, a technology
                  and software solutions company founded by{" "}
                  <span className="font-semibold text-philpzo-gold">Sujan S</span>. Every system
                  we engineer puts privacy, reliability, and intentional craftsmanship ahead of complexity.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-philpzo-ivory/90">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-philpzo-gold" />
                    Proprietor: Sujan S
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-philpzo-gold" />
                    Zero-Trust Product Engineering
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3 lg:col-span-4 lg:items-end">
                <Link to={isAuthenticated ? "/app" : "/register"} className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full rounded-full bg-philpzo-gold px-6 font-semibold text-[#181316] hover:bg-[#E2B85C] dark:bg-philpzo-gold dark:text-[#181316] sm:w-auto"
                  >
                    {isAuthenticated ? "Enter CloudVault" : "Start Using CloudVault"}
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
