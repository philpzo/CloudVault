import { Suspense, lazy, useState, type MouseEvent } from "react";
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
import type { VaultCanvasMode } from "@/components/marketing/VaultCanvas3D";
import { cn } from "@/utils/cn";

const VaultCanvas3D = lazy(() => import("@/components/marketing/VaultCanvas3D"));

function SpatialCanvasFallback({ mode }: { mode: VaultCanvasMode }) {
  const isViewOnly = mode === "view_only";
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <div
        className={cn(
          "absolute h-40 w-40 rounded-full border transition-all duration-500",
          isViewOnly ? "border-philpzo-gold/40" : "border-blue-400/40",
        )}
        style={{ transform: "rotateX(60deg) rotateZ(-15deg)" }}
      />
      <div className="h-16 w-16 rotate-45 rounded-xl border border-philpzo-gold/50 bg-gradient-to-br from-[#2B1B23] to-[#120E11] shadow-vault-3d" />
    </div>
  );
}

export function VaultHero3D() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [mode, setMode] = useState<VaultCanvasMode>("view_only");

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
      x: Number((-py * 6).toFixed(2)),
      y: Number((px * 8).toFixed(2)),
    });
  }

  function handleMouseLeave() {
    setTilt({ x: 0, y: 0 });
  }

  return (
    <div
      className="perspective-1200 relative mx-auto w-full max-w-xl select-none"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Architectural ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-5 rounded-[2rem] bg-gradient-to-tr from-philpzo-burgundy/35 via-philpzo-gold/15 to-electric-500/15 blur-3xl"
      />

      <div
        style={{
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
        className="preserve-3d relative overflow-hidden rounded-2xl border border-philpzo-gold/30 bg-[#1A1418]/95 text-white shadow-vault-3d backdrop-blur-xl transition-transform duration-200 ease-out"
      >
        {/* Top Spatial Engine Bar */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-philpzo-burgundy text-philpzo-gold ring-1 ring-philpzo-gold/40">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <p className="font-display text-xs font-semibold tracking-wide text-white">
                CloudVault Spatial Engine
              </p>
              <p className="text-[10px] text-slate-300/80">Zero-Trust Private Storage</p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Preview sharing mode"
            className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={mode === "view_only"}
              onClick={() => setMode("view_only")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "view_only"
                  ? "bg-philpzo-burgundy text-philpzo-gold-soft shadow-subtle ring-1 ring-philpzo-gold/40"
                  : "text-slate-300 hover:text-white",
              )}
            >
              View Only (15m)
            </button>
            <button
              type="button"
              aria-pressed={mode === "view_download"}
              onClick={() => setMode("view_download")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "view_download"
                  ? "bg-electric-600 text-white shadow-subtle"
                  : "text-slate-300 hover:text-white",
              )}
            >
              View &amp; Download
            </button>
          </div>
        </div>

        {/* 3D WebGL Monolith Stage + Floating Permission Cards */}
        <div className="relative px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
          {/* Interactive 3D Canvas Stage */}
          <div className="relative mx-auto h-52 w-full overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-[#120D11] via-[#1B1319] to-[#120D11] sm:h-60">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(214,168,75,0.14),transparent_62%)]"
            />
            <Suspense fallback={<SpatialCanvasFallback mode={mode} />}>
              <VaultCanvas3D mode={mode} className="h-full w-full" />
            </Suspense>

            <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[10px] font-medium text-philpzo-gold-soft backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-philpzo-gold" />
              {mode === "view_only" ? "15m Session Lock Active" : "Verified Download Channel"}
            </div>
          </div>

          {/* Floating Translucent Permission Cards */}
          <div className="relative z-10 -mt-7 space-y-3">
            {/* Primary File Layer */}
            <div
              style={{ transform: "translateZ(22px)" }}
              className={cn(
                "animate-vault-float rounded-xl border p-3.5 backdrop-blur-xl transition-all duration-300 sm:p-4",
                mode === "view_only"
                  ? "border-philpzo-gold/55 bg-[#FCFBF8]/95 text-[#181316] shadow-elevated dark:bg-[#191318]/95 dark:text-[#F4EFE6]"
                  : "border-white/15 bg-[#201920]/85 text-slate-200",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-philpzo-burgundy text-philpzo-gold">
                    <FileText className="h-4 w-4" />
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

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50/90 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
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

            {/* Secondary Folder Layer */}
            <div
              style={{ transform: "translateZ(14px)" }}
              className={cn(
                "rounded-xl border p-3.5 backdrop-blur-xl transition-all duration-300 sm:p-4",
                mode === "view_download"
                  ? "border-electric-500/60 bg-[#FCFBF8]/95 text-[#181316] shadow-elevated dark:bg-[#191318]/95 dark:text-[#F4EFE6]"
                  : "border-white/15 bg-[#201920]/85 text-slate-200",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-500/15 text-electric-500 dark:text-blue-400">
                    <FolderLock className="h-4 w-4" />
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

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
                    mode === "view_download"
                      ? "text-electric-600 dark:text-blue-400"
                      : "text-slate-300",
                  )}
                >
                  <Download className="h-3.5 w-3.5" />
                  Revocable anytime
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Telemetry Strip */}
          <div className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-3.5 py-2 text-[11px] text-slate-300">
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
