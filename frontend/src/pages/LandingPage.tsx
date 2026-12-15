import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderLock,
  FolderTree,
  Image,
  KeyRound,
  Link2Off,
  Lock,
  Presentation,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Users,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";

const STORAGE_FEATURES = [
  {
    icon: UploadCloud,
    title: "Fast Private Uploads",
    description:
      "Drag and drop documents, photos, decks, and archives directly into your encrypted workspace with instant quota tracking.",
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

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="bg-white text-vault-ink dark:bg-slate-950">
      {/* 1. Hero Section */}
      <section className="border-b border-vault-border bg-gradient-to-b from-philpzo-ivory-light/70 via-white to-white dark:from-philpzo-ivory-light/30 dark:via-slate-950 dark:to-slate-950">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:gap-12 sm:px-6 sm:py-16 md:py-24 lg:grid-cols-12 lg:items-center lg:px-8">
          <div className="lg:col-span-7">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-philpzo-burgundy/20 bg-philpzo-ivory-light px-3.5 py-1 text-xs font-semibold text-philpzo-burgundy dark:border-philpzo-gold/30 dark:text-[#E5A4BC]">
              <Sparkles className="h-3.5 w-3.5 text-philpzo-gold" />
              CloudVault — A product by PHILPZO
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-navy-900 dark:text-slate-100 sm:text-5xl sm:leading-[1.12]">
              CloudVault — Secure Cloud Storage &amp; Controlled File Sharing
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-vault-body sm:text-lg">
              Store private documents in isolated cloud storage and share files or folders with verified recipients—using{" "}
              <span className="font-semibold text-navy-900 dark:text-slate-100">View &amp; Download</span> or{" "}
              <span className="font-semibold text-philpzo-burgundy dark:text-[#E5A4BC]">15-minute View Only</span>{" "}
              protected sessions you can revoke anytime.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <Link to="/app">
                  <Button
                    size="lg"
                    variant="primary"
                    className="bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark"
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
                      className="bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark"
                    >
                      Get Started Free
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
            </div>

            <div className="mt-8 grid grid-cols-1 gap-3 text-xs text-vault-body sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                <span>Private access by default</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                <span>Independent 15-min View Only</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
                <span>Instant link revocation</span>
              </div>
            </div>
          </div>

          {/* Interactive Product Preview Illustration */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-vault-border bg-white shadow-elevated dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-vault-border bg-philpzo-charcoal px-4 py-3.5 text-white sm:px-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-philpzo-gold" />
                  <span className="text-xs font-semibold tracking-wide">
                    Protected Share Controls
                  </span>
                </div>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-amber-100">
                  Verified Access
                </span>
              </div>

              <div className="space-y-4 p-4 sm:p-5">
                <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-philpzo-burgundy text-white">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">Q4-Client-Brief.pdf</p>
                        <p className="truncate text-xs text-vault-muted">Shared with client@company.com</p>
                      </div>
                    </div>
                    <Badge variant="warning">View Only</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Clock className="h-3.5 w-3.5" />
                      15:00 window starts on first open
                    </span>
                    <span className="font-semibold">No Download</span>
                  </div>
                </div>

                <div className="rounded-xl border border-vault-border bg-white p-4 dark:bg-slate-950/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-electric-50 text-electric-600 dark:bg-electric-500/15 dark:text-blue-400">
                        <FolderTree className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">Design-Deliverables</p>
                        <p className="truncate text-xs text-vault-muted">Folder share · Verified team member</p>
                      </div>
                    </div>
                    <Badge variant="accent">View &amp; Download</Badge>
                  </div>
                  <p className="mt-2.5 text-xs text-vault-muted">
                    Stays accessible in Shared With Me until revoked by the owner.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2 & 3. Product Introduction + File Storage & Sharing Features */}
      <section id="features" className="border-b border-vault-border py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-philpzo-burgundy dark:text-[#E5A4BC]">
              Why CloudVault
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 dark:text-slate-100 sm:text-3xl">
              Private file management designed around real ownership
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-vault-body sm:text-base">
              Unlike public drive links that keep circulating after a project ends, CloudVault checks recipient identity, permission scope, and active status on every single open and download.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {STORAGE_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <Card key={feature.title} className="transition-shadow hover:shadow-card">
                  <CardContent className="p-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-philpzo-burgundy/15 bg-philpzo-ivory-light text-philpzo-burgundy dark:border-philpzo-gold/25 dark:text-philpzo-gold">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-navy-900 dark:text-slate-100">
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

      {/* 5. View Only vs View & Download Comparison */}
      <section id="sharing-modes" className="border-b border-vault-border bg-porcelain-50 py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-philpzo-burgundy dark:text-[#E5A4BC]">
              Flexible Sharing Permissions
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 dark:text-slate-100 sm:text-3xl">
              Two crystal-clear ways to share files and folders
            </h2>
            <p className="mt-3 text-sm text-vault-body sm:text-base">
              Choose the right balance between convenient collaboration and time-limited document confidentiality.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Card className="border-2 border-philpzo-burgundy/20 bg-white dark:border-philpzo-gold/25 dark:bg-slate-900">
              <CardContent className="p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-base font-bold text-navy-900 dark:text-slate-100">
                    <Lock className="h-5 w-5 text-philpzo-burgundy dark:text-[#E5A4BC]" />
                    View Only (15-Minute Session)
                  </span>
                  <Badge variant="warning">Protected</Badge>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-vault-body">
                  Built for sensitive proposals, drafts, and private images that should be inspected without granting local file copies.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-navy-900 dark:text-slate-200">
                  <li className="flex items-start gap-2">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-[#E5A4BC]" />
                    <span>15-minute timer begins only when each recipient first opens the file.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Eye className="mt-0.5 h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-[#E5A4BC]" />
                    <span>Watermarked with the viewer&apos;s verified email and timestamp inside the viewer.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Link2Off className="mt-0.5 h-4 w-4 shrink-0 text-philpzo-burgundy dark:text-[#E5A4BC]" />
                    <span>Downloads are blocked server-side and sessions cannot be reused after expiry.</span>
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-vault-border bg-white dark:bg-slate-900">
              <CardContent className="p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-base font-bold text-navy-900 dark:text-slate-100">
                    <Download className="h-5 w-5 text-electric-600 dark:text-blue-400" />
                    View &amp; Download
                  </span>
                  <Badge variant="accent">Collaborative</Badge>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-vault-body">
                  Designed for approved deliverables, client assets, and ongoing folder handoffs where recipients need original files.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-navy-900 dark:text-slate-200">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Preserves original file bytes, formatting, and integrity on download.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Appears automatically in the verified recipient&apos;s Shared With Me page.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Shield className="mt-0.5 h-4 w-4 shrink-0 text-electric-600 dark:text-blue-400" />
                    <span>Stays active until you revoke it, with optional expiration if needed.</span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 6 & 7. Privacy Benefits + How It Works */}
      <section id="how-it-works" className="border-b border-vault-border py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-philpzo-burgundy dark:text-[#E5A4BC]">
              Simple Workflow
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 dark:text-slate-100 sm:text-3xl">
              How CloudVault works in four clear steps
            </h2>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-vault-border bg-white p-5 shadow-subtle dark:bg-slate-900"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-philpzo-burgundy text-xs font-bold text-philpzo-gold">
                  {item.step}
                </span>
                <h3 className="mt-4 text-sm font-semibold text-navy-900 dark:text-slate-100">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-vault-muted">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Supported Previews */}
      <section id="previews" className="border-b border-vault-border bg-porcelain-50 py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-philpzo-burgundy dark:text-[#E5A4BC]">
                Built-In Reader
              </p>
              <h2 className="mt-1 text-2xl font-bold text-navy-900 dark:text-slate-100">
                Supported in-browser protected previews
              </h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-vault-muted">
              Recipients inspect documents safely inside CloudVault without downloading unverified copies first.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PREVIEW_FORMATS.map((fmt) => {
              const Icon = fmt.icon;
              return (
                <div
                  key={fmt.label}
                  className="flex items-center gap-3.5 rounded-xl border border-vault-border bg-white p-4 dark:bg-slate-900"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-philpzo-ivory-light text-philpzo-burgundy dark:text-philpzo-gold">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-navy-900 dark:text-slate-100">{fmt.label}</p>
                    <p className="text-xs text-vault-muted">{fmt.formats}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. About PHILPZO Section */}
      <section id="about-philpzo" className="bg-white py-14 dark:bg-slate-950 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-2xl border border-philpzo-burgundy/20 bg-philpzo-charcoal text-white shadow-elevated dark:border-philpzo-gold/20">
            <div className="grid gap-8 p-6 sm:p-8 md:p-12 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-philpzo-gold">
                  THINK BEYOND. CREATE BEYOND.
                </p>
                <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                  About PHILPZO
                </h2>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-amber-50/90 sm:text-base">
                  CloudVault is designed, built, and owned by{" "}
                  <span className="font-semibold text-white">PHILPZO</span>, a premium technology
                  and software solutions company founded by{" "}
                  <span className="font-semibold text-philpzo-gold">Sujan S</span>. Every system
                  we engineer puts privacy, reliability, and intuitive craftsmanship ahead of complexity.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-philpzo-ivory/80">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1">
                    <KeyRound className="h-3.5 w-3.5 text-philpzo-gold" />
                    Proprietor: Sujan S
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-philpzo-gold" />
                    Zero-Trust Product Engineering
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3 lg:col-span-4 lg:items-end">
                <Link to={isAuthenticated ? "/app" : "/register"} className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full bg-philpzo-gold font-semibold text-philpzo-charcoal hover:bg-philpzo-gold/90 sm:w-auto"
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
