import * as React from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  badgeText?: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  badgeText,
  action,
  secondaryAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-vault-border/50 bg-porcelain-100/60 px-6 py-12 text-center dark:bg-white/[0.035]",
        className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-porcelain-100 text-navy-800 dark:bg-white/[0.06] dark:text-slate-200">
        {icon}
      </div>
      {badgeText ? (
        <Badge variant="preview" className="mb-2.5">
          {badgeText}
        </Badge>
      ) : null}
      <h3 className="text-base font-semibold text-navy-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-vault-muted">
        {description}
      </p>
      {action || secondaryAction ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
