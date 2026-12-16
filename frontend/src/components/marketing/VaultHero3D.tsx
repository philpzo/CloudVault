import { useState, type MouseEvent } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  FolderLock,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";

type ShowcaseMode = "view_only" | "view_download";

export function VaultHero3D() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [mode, setMode] = useState<ShowcaseMode>("view_only");

  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((-py * 8).toFixed(2)),
      y: Number((px * 10).toFixed(2)),
    });
  }

  function handleMouseLeave() {
    setTilt({ x: 0, y: 0 });
  }

  return (
    <div
      className="perspective-1200 relative mx-auto w-full max-w-lg select-none"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Subtle architectural ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-philpzo-burgundy/20 via-philpzo-gold/15 to-electric-500/10 blur-2xl dark:from-philpzo-burgundy/35 dark:via-philpzo-gold/20"
      />

      <div
        style={{
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
        className="preserve-3d relative rounded-2xl border border-philpzo-gold/30 bg-philpzo-charcoal text-white shadow-vault-3d transition-transform duration-200 ease-out"
      >
        {/* Top Vault Chassis Bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-philpzo-burgundy text-philpzo-gold ring-1 ring-philpzo-gold/40">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <p className="font-display text-xs font-semibold tracking-wide text-white">
                CloudVault Spatial Engine
              </p>
              <p className="text-[10px] text-slate-300">Zero-Trust Private Storage</p>
            </div>
          </div>

          <div className="inline-flex rounded-lg border border-white/15 bg-black/25 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMode("view_only")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "view_only"
                  ? "bg-philpzo-burgundy text-white shadow-subtle"
                  : "text-slate-300 hover:text-white",
              )}
            >
              View Only
            </button>
            <button
              type="button"
              onClick={() => setMode("view_download")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "view_download"
                  ? "bg-electric-600 text-white shadow-subtle"
                  : "text-slate-300 hover:text-white",
              )}
            >
              Download
            </button>
          </div>
        </div>

        {/* 3D Layered Workspace Composition */}
        <div className="space-y-3.5 p-5">
          {/* Primary Elevated File Layer */}
          <div
            style={{ transform: "translateZ(26px)" }}
            className={cn(
              "animate-vault-float rounded-xl border p-4 transition-all duration-300",
              mode === "view_only"
                ? "border-philpzo-gold/50 bg-white text-navy-900 shadow-elevated dark:bg-slate-900 dark:text-slate-100"
                : "border-white/10 bg-white/5 text-slate-200",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-philpzo-burgundy text-philpzo-gold">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold">
                    Q4-Client-Brief.pdf
                  </p>
                  <p
                    className={cn(
                      "truncate text-xs",
                      mode === "view_only" ? "text-vault-muted" : "text-slate-400",
                    )}
                  >
                    Recipient: client@company.com
                  </p>
                </div>
              </div>
              <Badge variant="warning">View Only</Badge>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="h-3.5 w-3.5" />
                15:00 window starts on first open
              </span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <Lock className="h-3 w-3" />
                Watermarked
              </span>
            </div>
          </div>

          {/* Secondary Elevated Folder Layer */}
          <div
            style={{ transform: "translateZ(18px)" }}
            className={cn(
              "rounded-xl border p-4 transition-all duration-300",
              mode === "view_download"
                ? "border-electric-500/60 bg-white text-navy-900 shadow-elevated dark:bg-slate-900 dark:text-slate-100"
                : "border-white/10 bg-white/5 text-slate-200",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electric-500/15 text-electric-500 dark:text-blue-400">
                  <FolderLock className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold">
                    Design-Deliverables
                  </p>
                  <p
                    className={cn(
                      "truncate text-xs",
                      mode === "view_download" ? "text-vault-muted" : "text-slate-400",
                    )}
                  >
                    Shared Folder · Verified Identity
                  </p>
                </div>
              </div>
              <Badge variant="accent">View &amp; Download</Badge>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5",
                  mode === "view_download" ? "text-vault-body" : "text-slate-300",
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Original format preserved
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  mode === "view_download" ? "text-electric-600 dark:text-blue-400" : "text-slate-300",
                )}
              >
                <Download className="h-3.5 w-3.5" />
                Revocable anytime
              </span>
            </div>
          </div>

          {/* Bottom Telemetry Strip */}
          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-3.5 py-2 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-philpzo-gold" />
              In-app protected preview
            </span>
            <span className="font-mono text-philpzo-gold">PHILPZO · Zero-Trust</span>
          </div>
        </div>
      </div>
    </div>
  );
}
