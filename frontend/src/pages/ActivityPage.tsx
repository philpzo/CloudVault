import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Activity,
  Eye,
  KeyRound,
  Link2,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PREVIEW_ACTIVITY } from "@/data/demoPreview";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import type { ActivityCategory } from "@/types/ui";
import { cn } from "@/utils/cn";

const ACTIVITY_FILTERS: { value: "all" | ActivityCategory; label: string }[] = [
  { value: "all", label: "All Events" },
  { value: "upload", label: "Upload" },
  { value: "access", label: "Access" },
  { value: "share", label: "Share" },
  { value: "revoke", label: "Revoke" },
  { value: "security", label: "Security" },
];

function EventCategoryBadge({ category }: { category: ActivityCategory }) {
  switch (category) {
    case "upload":
      return (
        <Badge variant="accent" className="gap-1">
          <Upload className="h-3 w-3" />
          Upload
        </Badge>
      );
    case "access":
      return (
        <Badge variant="neutral" className="gap-1">
          <Eye className="h-3 w-3" />
          Access
        </Badge>
      );
    case "share":
      return (
        <Badge variant="success" className="gap-1">
          <Link2 className="h-3 w-3" />
          Share
        </Badge>
      );
    case "revoke":
      return (
        <Badge variant="danger" className="gap-1">
          <ShieldAlert className="h-3 w-3" />
          Revoke
        </Badge>
      );
    default:
      return (
        <Badge variant="navy" className="gap-1">
          <KeyRound className="h-3 w-3" />
          Security
        </Badge>
      );
  }
}

export function ActivityPage() {
  const { showPreviewData } = useOutletContext<AppShellContext>();
  const [selectedFilter, setSelectedFilter] = useState<"all" | ActivityCategory>("all");

  const visibleEvents = useMemo(() => {
    if (!showPreviewData) return [];
    if (selectedFilter === "all") return PREVIEW_ACTIVITY;
    return PREVIEW_ACTIVITY.filter((event) => event.category === selectedFilter);
  }, [showPreviewData, selectedFilter]);

  return (
    <div className="space-y-5">
      {/* Category Filter Strip */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4 sm:p-5">
          <span className="mr-1 text-xs font-medium text-vault-muted">
            Event Category:
          </span>
          {ACTIVITY_FILTERS.map((filter) => {
            const active = selectedFilter === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setSelectedFilter(filter.value)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50",
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Activity Timeline or Empty State */}
      {visibleEvents.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title={
            showPreviewData
              ? "No sample events in this category"
              : "No audit activity recorded yet"
          }
          badgeText="Module 1 Empty State"
          description="CloudVault will record immutable upload, download, share issuance, revocation, and zero-trust verification events in this timeline."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Audit Timeline Preview</CardTitle>
            <CardDescription>
              Structured chronological log layout for zero-trust observability
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="relative ml-3 space-y-6 border-l border-vault-border pl-6">
              {visibleEvents.map((item) => (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[31px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-electric-500 ring-1 ring-electric-100"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <EventCategoryBadge category={item.category} />
                      <span className="text-sm font-semibold text-navy-900">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-xs text-vault-muted">{item.timestampLabel}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-vault-body">{item.detail}</p>
                  <p className="mt-1 text-xs text-vault-muted">Actor: {item.actorLabel}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
