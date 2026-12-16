import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-philpzo-burgundy text-white hover:bg-philpzo-burgundy-dark shadow-subtle dark:bg-philpzo-gold dark:text-[#181316] dark:hover:bg-[#E2B85C]",
        accent: "bg-electric-600 text-white hover:bg-electric-700 shadow-subtle",
        secondary:
          "bg-porcelain-100 text-vault-ink border border-vault-border hover:bg-porcelain-200",
        outline:
          "border border-vault-border bg-[#FCFBF8] text-vault-ink hover:bg-porcelain-100 dark:bg-[#1A151A] dark:text-[#F4EFE6] dark:hover:bg-[#241D24]",
        ghost: "text-vault-body hover:bg-porcelain-100 hover:text-vault-ink",
        danger: "bg-red-600 text-white hover:bg-red-700 shadow-subtle",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, isLoading = false, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {children}
      </button>
    );
  },
);

Button.displayName = "Button";
