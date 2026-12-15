import { useEffect, useState } from "react";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Eye,
  KeyRound,
  Link2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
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
import { fetchPaginatedActivity } from "@/services/dashboardService";
import type { ActivityLogItem } from "@/types/api";
import type { ActivityCategory } from "@/types/ui";
import { cn } from "@/utils/cn";

const ACTIVITY_FILTERS: { value: "all" | ActivityCategory; label: string }[] = [
  { value: "all", label: "All Events" },
  { value: "auth", label: "Auth" },
  { value: "upload", label: "Upload" },
  { value: "access", label: "Access" },
  { value: "share", label: "Share" },
  { value: "revoke", label: "Revoke" },
  { value: "security", label: "Security" },
];

const OUTCOME_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "All Outcomes" },
  { value: "success", label: "Success" },
  { value: "denied", label: "Denied" },
  { value: "warning", label: "Warning" },
];

function EventCategoryBadge({ category }: { category: string }) {
  switch (category) {
    case "auth":
      return (
        <Badge variant="navy" className="gap-1">
          <ShieldCheck className="h-3 w-3" />
          Auth
        </Badge>
      );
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
  const [selectedCategory, setSelectedCategory] = useState<"all" | ActivityCategory>("all");
  const [selectedOutcome, setSelectedOutcome] = useState<string>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setIsLoading(true);

    fetchPaginatedActivity(
      accessToken,
      {
        page,
        page_size: 20,
        category: selectedCategory,
        outcome: selectedOutcome,
        search: debouncedSearch,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setEvents(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEvents([]);
        setTotal(0);
        setTotalPages(1);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [accessToken, page, selectedCategory, selectedOutcome, debouncedSearch]);

  return (
    <div className="space-y-5">
      {/* Category, Outcome, and Search Filter Strip */}
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-vault-muted">
                Event Category:
              </span>
              {ACTIVITY_FILTERS.map((filter) => {
                const active = selectedCategory === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(filter.value);
                      setPage(1);
                    }}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-navy-900 bg-navy-900 text-white dark:border-electric-500 dark:bg-electric-600"
                        : "border-vault-border bg-white text-vault-body hover:bg-porcelain-50 dark:bg-slate-900 dark:hover:bg-slate-800",
                    )}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <select
                aria-label="Filter by outcome"
                value={selectedOutcome}
                onChange={(e) => {
                  setSelectedOutcome(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-vault-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy-900 dark:bg-slate-900 dark:text-slate-100"
              >
                {OUTCOME_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-vault-muted" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search audit events..."
                  className="h-9 w-full rounded-md border border-vault-border bg-white py-1 pl-8 pr-3 text-xs text-navy-900 placeholder:text-vault-muted focus:border-electric-500 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <LoadingState label="Loading activity timeline..." rows={3} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title={
            selectedCategory !== "all" || selectedOutcome !== "all" || debouncedSearch
              ? "No matching audit events"
              : "No audit activity recorded yet"
          }
          badgeText={
            selectedCategory !== "all" || selectedOutcome !== "all" || debouncedSearch
              ? "Filtered"
              : "Audit Ready"
          }
          description="Authentication events, uploads, downloads, folder actions, share lifecycle changes, and denied access attempts are logged here."
        />
      ) : (
        <Card>
          <CardHeader className="flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Audit Timeline</CardTitle>
              <CardDescription>
                Showing {events.length} of {total} verified audit events
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <span className="text-xs font-medium text-vault-muted">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="relative ml-3 space-y-6 border-l border-vault-border pl-6">
              {events.map((item) => (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute -left-[31px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white ring-1",
                      item.outcome === "denied"
                        ? "bg-rose-500 ring-rose-100"
                        : item.outcome === "warning"
                          ? "bg-amber-500 ring-amber-100"
                          : "bg-electric-500 ring-electric-100",
                    )}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <EventCategoryBadge category={item.category} />
                      <Badge
                        variant={
                          item.outcome === "denied"
                            ? "danger"
                            : item.outcome === "warning"
                              ? "warning"
                              : "success"
                        }
                      >
                        {item.outcome ?? "success"}
                      </Badge>
                      <span className="font-mono text-xs font-semibold text-navy-900 dark:text-slate-100">
                        {item.action}
                      </span>
                    </div>
                    <span className="text-xs text-vault-muted">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-vault-body">{item.detail}</p>
                  {item.ip_address ? (
                    <p className="mt-1 font-mono text-[11px] text-vault-muted">
                      Source IP: {item.ip_address}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
