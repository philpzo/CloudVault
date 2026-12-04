import { useEffect, useMemo, useState } from "react";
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
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { fetchUserActivities } from "@/services/fileService";
import type { ActivityLogItem } from "@/types/api";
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

function EventCategoryBadge({ category }: { category: string }) {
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
  const { accessToken } = useAuth();
  const [events, setEvents] = useState<ActivityLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<"all" | ActivityCategory>("all");

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setIsLoading(true);
    fetchUserActivities(accessToken, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setEvents(res.items);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEvents([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });
    return () => controller.abort();
  }, [accessToken]);

  const visibleEvents = useMemo(() => {
    if (selectedFilter === "all") return events;
    return events.filter((event) => event.category === selectedFilter);
  }, [events, selectedFilter]);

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

      {isLoading ? (
        <LoadingState label="Loading activity timeline..." rows={3} />
      ) : visibleEvents.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title={
            events.length > 0
              ? "No events in this category"
              : "No audit activity recorded yet"
          }
          badgeText={events.length > 0 ? "Filtered" : "Audit Ready"}
          description="File uploads, security rejections, and future access or sharing events are automatically logged here."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Audit Timeline</CardTitle>
            <CardDescription>
              Recorded file upload and zero-trust verification events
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
                      {item.outcome && item.outcome !== "success" ? (
                        <Badge variant={item.outcome === "denied" ? "danger" : "warning"}>
                          {item.outcome}
                        </Badge>
                      ) : null}
                      <span className="font-mono text-xs font-semibold text-navy-900">
                        {item.action}
                      </span>
                    </div>
                    <span className="text-xs text-vault-muted">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-vault-body">{item.detail}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
