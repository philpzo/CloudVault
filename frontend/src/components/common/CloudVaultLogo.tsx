import { cn } from "@/utils/cn";

interface CloudVaultLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  inverted?: boolean;
  className?: string;
}

const sizeMap = {
  sm: { icon: "h-7 w-7", text: "text-base" },
  md: { icon: "h-8 w-8", text: "text-lg" },
  lg: { icon: "h-10 w-10", text: "text-xl" },
} as const;

export function CloudVaultLogo({
  size = "md",
  showTagline = false,
  inverted = false,
  className,
}: CloudVaultLogoProps) {
  const dims = sizeMap[size];

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={cn(dims.icon, "shrink-0")}
      >
        <rect
          width="36"
          height="36"
          rx="9"
          fill={inverted ? "#112240" : "#0B162C"}
        />
        <path
          d="M18 8L27 11.8V18.2C27 23.6 23.2 28.2 18 29.8C12.8 28.2 9 23.6 9 18.2V11.8L18 8Z"
          fill="#112240"
          stroke="#2563EB"
          strokeWidth="1.8"
        />
        <circle cx="18" cy="17.5" r="2.4" fill="#FFFFFF" />
        <path
          d="M18 19.9V23.2"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <div className="flex flex-col leading-none">
        <span
          className={cn(
            "font-semibold tracking-tight",
            dims.text,
            inverted ? "text-white" : "text-navy-900 dark:text-slate-100",
          )}
        >
          CloudVault
        </span>
        {showTagline ? (
          <span
            className={cn(
              "mt-0.5 text-[11px] font-medium",
              inverted ? "text-slate-300" : "text-vault-muted",
            )}
          >
            Zero-Trust Cloud Storage
          </span>
        ) : null}
      </div>
    </div>
  );
}
