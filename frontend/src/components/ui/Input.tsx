import * as React from "react";
import { cn } from "@/utils/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, hint, error, leadingIcon, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    return (
      <div className="w-full">
        {label ? (
          <label
            htmlFor={inputId}
            className="mb-1.5 block text-xs font-medium text-navy-900 dark:text-slate-200"
          >
            {label}
          </label>
        ) : null}
        <div className="relative">
          {leadingIcon ? (
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-vault-muted">
              {leadingIcon}
            </span>
          ) : null}
          <input
            id={inputId}
            ref={ref}
            className={cn(
              "flex h-9 w-full rounded-lg border bg-white px-3 py-1.5 text-sm text-navy-900 placeholder:text-slate-400 transition-colors dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500",
              "border-vault-border focus:border-electric-500 focus:outline-none focus:ring-2 focus:ring-electric-500/15",
              "disabled:cursor-not-allowed disabled:bg-porcelain-100 disabled:text-slate-400 dark:disabled:text-slate-500",
              leadingIcon && "pl-9",
              error && "border-red-400 focus:border-red-500 focus:ring-red-500/15",
              className,
            )}
            {...props}
          />
        </div>
        {error ? (
          <p className="mt-1 text-xs text-red-600">{error}</p>
        ) : hint ? (
          <p className="mt-1 text-xs text-vault-muted">{hint}</p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = "Input";
