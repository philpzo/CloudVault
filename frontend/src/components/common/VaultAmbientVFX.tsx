import { useEffect, useRef } from "react";
import { cn } from "@/utils/cn";

export type VaultVFXVariant = "landing" | "dashboard" | "explorer" | "auth";

interface VaultAmbientVFXProps {
  variant?: VaultVFXVariant;
  className?: string;
}

const PARTICLES = [
  { top: "14%", left: "12%", size: "h-1 w-1", delay: "0s", duration: "9s" },
  { top: "26%", left: "78%", size: "h-1.5 w-1.5", delay: "1.4s", duration: "11s" },
  { top: "52%", left: "22%", size: "h-1 w-1", delay: "2.6s", duration: "10s" },
  { top: "68%", left: "84%", size: "h-1.5 w-1.5", delay: "0.8s", duration: "12s" },
  { top: "82%", left: "42%", size: "h-1 w-1", delay: "3.1s", duration: "9.5s" },
  { top: "38%", left: "58%", size: "h-1 w-1", delay: "1.9s", duration: "10.5s" },
];

export function VaultAmbientVFX({
  variant = "dashboard",
  className,
}: VaultAmbientVFXProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Pause CSS ambient animations when browser tab is hidden
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncVisibility = () => {
      document.documentElement.classList.toggle("vfx-paused", document.hidden);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  // Pointer-responsive ambient spotlight on desktop without React state re-renders
  useEffect(() => {
    if (variant === "explorer" || typeof window === "undefined") return;
    const coarsePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (coarsePointer || reducedMotion) return;

    let rafId = 0;
    const handleMove = (event: PointerEvent) => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const el = rootRef.current;
        if (!el) return;
        const xPct = Math.round((event.clientX / Math.max(1, window.innerWidth)) * 100);
        const yPct = Math.round((event.clientY / Math.max(1, window.innerHeight)) * 100);
        el.style.setProperty("--vfx-mx", `${xPct}%`);
        el.style.setProperty("--vfx-my", `${yPct}%`);
      });
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [variant]);

  const showParticles = variant === "landing" || variant === "auth";
  const isQuiet = variant === "explorer";

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-0 overflow-hidden select-none",
        className,
      )}
    >
      {/* Subtle spatial grid for landing & auth */}
      {variant === "landing" || variant === "auth" ? (
        <div className="vault-grid-bg absolute inset-0 opacity-35 dark:opacity-20" />
      ) : null}

      {/* Primary burgundy ambient illumination */}
      <div
        className={cn(
          "vfx-aurora absolute -left-32 -top-32 rounded-full blur-3xl",
          isQuiet
            ? "h-80 w-80 bg-philpzo-burgundy/[0.04] dark:bg-philpzo-burgundy/[0.12]"
            : variant === "landing"
              ? "h-[34rem] w-[34rem] bg-philpzo-burgundy/[0.10] dark:bg-philpzo-burgundy/[0.26]"
              : "h-[28rem] w-[28rem] bg-philpzo-burgundy/[0.06] dark:bg-philpzo-burgundy/[0.18]",
        )}
      />

      {/* Secondary antique-gold ambient illumination */}
      <div
        style={{ animationDelay: "-8s" }}
        className={cn(
          "vfx-aurora absolute -bottom-36 -right-28 rounded-full blur-3xl",
          isQuiet
            ? "h-72 w-72 bg-philpzo-gold/[0.04] dark:bg-philpzo-gold/[0.08]"
            : variant === "landing"
              ? "h-[32rem] w-[32rem] bg-philpzo-gold/[0.12] dark:bg-philpzo-gold/[0.14]"
              : "h-[26rem] w-[26rem] bg-philpzo-gold/[0.07] dark:bg-philpzo-gold/[0.10]",
        )}
      />

      {/* Desktop pointer-tracked soft radial illumination */}
      {!isQuiet ? (
        <div
          className="hidden md:block absolute inset-0 opacity-60 transition-opacity duration-500 dark:opacity-80"
          style={{
            background:
              "radial-gradient(640px circle at var(--vfx-mx, 50%) var(--vfx-my, 28%), rgba(214, 168, 75, 0.08), transparent 62%)",
          }}
        />
      ) : null}

      {/* Restrained micro-particles (hidden on small mobile screens to save battery) */}
      {showParticles ? (
        <div className="hidden sm:block">
          {PARTICLES.map((p, idx) => (
            <span
              key={idx}
              style={{
                top: p.top,
                left: p.left,
                animationDelay: p.delay,
                animationDuration: p.duration,
              }}
              className={cn(
                "vfx-particle absolute rounded-full bg-philpzo-gold/60 dark:bg-philpzo-gold/70",
                p.size,
              )}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
