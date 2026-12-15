import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import type { ScreenType } from "@/context/ThemeContext";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/utils/cn";

export const SCREEN_TYPE_OPTIONS: {
  value: ScreenType;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Sun;
}[] = [
  {
    value: "light",
    label: "Light",
    shortLabel: "Light",
    description: "Bright clean porcelain workspace for daytime use.",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    shortLabel: "Dark",
    description: "Low-glare dark workspace easy on the eyes at night.",
    icon: Moon,
  },
  {
    value: "system",
    label: "System Default",
    shortLabel: "System",
    description: "Automatically follows your device appearance setting.",
    icon: Monitor,
  },
];

interface ScreenTypeSelectorProps {
  variant?: "compact" | "segmented" | "cards";
  className?: string;
  inverted?: boolean;
}

export function ScreenTypeSelector({
  variant = "compact",
  className,
  inverted = false,
}: ScreenTypeSelectorProps) {
  const { screenType, resolvedTheme, setScreenType } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  if (variant === "cards") {
    return (
      <div
        role="radiogroup"
        aria-label="Screen type preference"
        className={cn("grid gap-3 sm:grid-cols-3", className)}
      >
        {SCREEN_TYPE_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = screenType === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setScreenType(option.value)}
              className={cn(
                "flex flex-col items-start rounded-xl border p-3.5 text-left transition-all",
                active
                  ? "border-philpzo-burgundy bg-philpzo-ivory-light ring-1 ring-philpzo-burgundy/30 dark:border-philpzo-gold dark:ring-philpzo-gold/30"
                  : "border-vault-border bg-white hover:bg-porcelain-50 dark:bg-slate-900",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-lg border",
                    active
                      ? "border-philpzo-burgundy/20 bg-philpzo-burgundy text-white"
                      : "border-vault-border bg-porcelain-50 text-vault-body",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                {active ? (
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-philpzo-burgundy text-white dark:bg-philpzo-gold dark:text-philpzo-charcoal">
                    <Check className="h-3 w-3" />
                  </span>
                ) : null}
              </div>
              <p className="mt-2.5 text-xs font-semibold text-navy-900 dark:text-slate-100">
                {option.label}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-vault-muted">
                {option.description}
              </p>
              {option.value === "system" && active ? (
                <span className="mt-2 rounded bg-porcelain-100 px-1.5 py-0.5 text-[10px] font-medium capitalize text-vault-body">
                  Active: {resolvedTheme}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === "segmented") {
    return (
      <div
        role="group"
        aria-label="Screen type"
        className={cn(
          "grid grid-cols-3 gap-1 rounded-lg border p-1",
          inverted
            ? "border-white/15 bg-white/5"
            : "border-vault-border bg-porcelain-50",
          className,
        )}
      >
        {SCREEN_TYPE_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = screenType === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setScreenType(option.value)}
              aria-pressed={active}
              className={cn(
                "flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors",
                active
                  ? inverted
                    ? "bg-philpzo-burgundy text-white shadow-subtle"
                    : "bg-white text-navy-900 shadow-subtle dark:bg-slate-800 dark:text-slate-100"
                  : inverted
                    ? "text-slate-300 hover:bg-white/10 hover:text-white"
                    : "text-vault-muted hover:text-navy-900 dark:hover:text-slate-100",
              )}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{option.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const currentOption =
    SCREEN_TYPE_OPTIONS.find((item) => item.value === screenType) ?? SCREEN_TYPE_OPTIONS[2];
  const CurrentIcon = currentOption.icon;

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Screen type: ${currentOption.label}`}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Screen type: ${currentOption.label}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-vault-border bg-white px-2.5 text-xs font-medium text-navy-900 transition-colors hover:bg-porcelain-100 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <CurrentIcon className="h-3.5 w-3.5 shrink-0 text-philpzo-burgundy dark:text-philpzo-gold" />
        <span className="hidden xl:inline">{currentOption.shortLabel}</span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Select screen type"
          className="absolute right-0 z-50 mt-1.5 w-48 rounded-xl border border-vault-border bg-white p-1.5 shadow-elevated dark:bg-slate-900"
        >
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-vault-muted">
            Screen Type
          </p>
          {SCREEN_TYPE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = screenType === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setScreenType(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                  active
                    ? "bg-philpzo-ivory-light font-semibold text-navy-900 dark:text-slate-100"
                    : "text-vault-body hover:bg-porcelain-100 hover:text-navy-900 dark:hover:text-slate-100",
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{option.label}</span>
                </span>
                {active ? (
                  <Check className="h-3.5 w-3.5 text-philpzo-burgundy dark:text-philpzo-gold" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
