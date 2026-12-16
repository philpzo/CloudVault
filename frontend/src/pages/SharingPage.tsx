import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Clock,
  Eye,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import { CreateShareDialog } from "@/components/sharing/CreateShareDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import {
  getShareDetail,
  listShares,
  revokeShareLink,
} from "@/services/shareService";
import type { ShareItemV2 } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatBytes } from "@/utils/format";

type ShareFilter = "all" | "active" | "expired" | "revoked";

const STATUS_BADGE_MAP: Record<
  ShareItemV2["status"],
  { label: string; variant: "success" | "neutral" | "danger" }
> = {
  active: { label: "Active", variant: "success" },
  expired: { label: "Expired", variant: "neutral" },
  revoked: { label: "Revoked", variant: "danger" },
};

export function SharingPage() {
  const { accessToken } = useAuth();
  const [shares, setShares] = useState<ShareItemV2[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ShareFilter>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [detailShare, setDetailShare] = useState<ShareItemV2 | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadShares = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setError(null);
      try {
        const res = await listShares(accessToken, signal);
        if (!signal?.aborted) {
          setShares(res.items);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load share links.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadShares(controller.signal);
    return () => controller.abort();
  }, [loadShares]);

  const activeCount = useMemo(
    () => shares.filter((s) => s.status === "active").length,
    [shares],
  );
  const expiredCount = useMemo(
    () => shares.filter((s) => s.status === "expired").length,
    [shares],
  );
  const revokedCount = useMemo(
    () => shares.filter((s) => s.status === "revoked").length,
    [shares],
  );

  const visibleShares = useMemo(() => {
    if (filter === "all") return shares;
    return shares.filter((s) => s.status === filter);
  }, [shares, filter]);

  async function handleInspectDetail(share: ShareItemV2) {
    if (!accessToken) return;
    try {
      const fresh = await getShareDetail(accessToken, share.id);
      setDetailShare(fresh);
    } catch {
      setDetailShare(share);
    }
  }

  async function handleRevoke(shareId: string) {
    if (!accessToken) return;
    setRevokingId(shareId);
    setError(null);
    try {
      await revokeShareLink(accessToken, shareId);
      await loadShares();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke share link.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Editorial Top Summary Strip */}
      <Card className="overflow-hidden border-vault-border/90">
        <CardContent className="flex flex-col gap-4 bg-philpzo-ivory-light/60 p-5 dark:bg-porcelain-100/50 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-philpzo-burgundy dark:text-philpzo-gold">
              Outbound Access Control
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-semibold tracking-tight text-vault-ink">
              Controlled Share Links &amp; Expiry Management
            </h2>
            <p className="mt-1 text-xs text-vault-muted">
              Every download validates token hash, expiry, file availability, and revocation in real time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadShares()}
              isLoading={isLoading}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button size="md" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Share Link
            </Button>
          </div>
        </CardContent>
        <div className="grid divide-y divide-vault-border/70 border-t border-vault-border/70 bg-white dark:bg-porcelain-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="flex items-center justify-between px-5 py-3.5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-vault-muted">
                Active Links
              </p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-vault-ink">{activeCount}</p>
            </div>
            <Badge variant="success">Active</Badge>
          </div>
          <div className="flex items-center justify-between px-5 py-3.5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-vault-muted">
                Expired Links
              </p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-vault-ink">{expiredCount}</p>
            </div>
            <Badge variant="neutral">Expired</Badge>
          </div>
          <div className="flex items-center justify-between px-5 py-3.5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-vault-muted">
                Revoked Links
              </p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-vault-ink">{revokedCount}</p>
            </div>
            <Badge variant="danger">Revoked</Badge>
          </div>
        </div>
      </Card>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vault-border bg-white px-4 py-3 shadow-subtle dark:bg-porcelain-100">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium text-vault-muted">Status:</span>
          {(["all", "active", "expired", "revoked"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium capitalize transition-all",
                filter === tab
                  ? "border-philpzo-burgundy bg-philpzo-burgundy text-white shadow-subtle dark:border-philpzo-gold dark:bg-philpzo-gold dark:text-[#181316]"
                  : "border-vault-border bg-white text-vault-body hover:border-philpzo-burgundy/40 hover:bg-philpzo-ivory-light dark:bg-porcelain-100 dark:hover:border-philpzo-gold/40 dark:hover:bg-porcelain-200",
              )}
            >
              {tab}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] font-medium text-vault-muted">
          {visibleShares.length} shown
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState label="Loading share links..." rows={3} />
      ) : visibleShares.length === 0 ? (
        <EmptyState
          icon={<Link2 className="h-5 w-5" />}
          title={shares.length > 0 ? `No ${filter} share links` : "No share links created yet"}
          badgeText={shares.length > 0 ? "Filtered" : "Ready"}
          description="Create an expiring, optionally recipient-restricted share link for any uploaded file."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Create Share Link
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader className="bg-philpzo-ivory-light/50 dark:bg-porcelain-100/50">
            <CardTitle className="font-serif text-lg tracking-tight">
              Managed Share Links ({visibleShares.length})
            </CardTitle>
            <CardDescription>
              Monitor access counts, expiry windows, and revoke links immediately
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-vault-border/70 p-0">
            {visibleShares.map((share) => {
              const badge = STATUS_BADGE_MAP[share.status];
              return (
                <div
                  key={share.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-philpzo-ivory-light/60 dark:hover:bg-porcelain-200/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-vault-ink">
                        {share.resource_name || share.filename}
                      </span>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      <Badge variant={share.permission_mode === "view_only" ? "warning" : "neutral"}>
                        {share.permission_mode === "view_only"
                          ? `View Only (${share.view_duration_minutes ?? 15}m)`
                          : "View & Download"}
                      </Badge>
                      {share.resource_type === "folder" ? (
                        <Badge variant="neutral">Folder</Badge>
                      ) : null}
                      {share.invitation_status === "pending_verification" ? (
                        <Badge variant="warning">Pending Email Verification</Badge>
                      ) : null}
                      {share.recipient_email ? (
                        <Badge variant="accent" className="gap-1">
                          <Mail className="h-3 w-3" />
                          {share.recipient_email}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-vault-muted">
                      <span className="font-mono">{share.token_prefix}••••</span>
                      <span>{share.access_count} accesses</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {share.permission_mode === "view_only"
                          ? "15-min timer per recipient (starts on open)"
                          : new Date(share.expires_at).getTime() - Date.now() > 365 * 86400_000
                            ? "Active until revoked"
                            : `Expires ${new Date(share.expires_at).toLocaleString()}`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleInspectDetail(share)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={share.status !== "active" || revokingId === share.id}
                      isLoading={revokingId === share.id}
                      onClick={() => void handleRevoke(share.id)}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      {share.status === "revoked" ? "Revoked" : "Revoke"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {accessToken ? (
        <CreateShareDialog
          open={createOpen}
          accessToken={accessToken}
          onClose={() => setCreateOpen(false)}
          onShareCreated={() => {
            void loadShares();
          }}
        />
      ) : null}

      {/* Share Details Dialog */}
      <Dialog
        open={detailShare !== null}
        onClose={() => setDetailShare(null)}
        title="Share Link Details"
        description={detailShare?.filename}
        footer={
          <Button size="sm" onClick={() => setDetailShare(null)}>
            Close
          </Button>
        }
      >
        {detailShare ? (
          <div className="space-y-2.5 rounded-lg border border-vault-border bg-porcelain-50 p-3.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Status</span>
              <Badge variant={STATUS_BADGE_MAP[detailShare.status].variant}>
                {STATUS_BADGE_MAP[detailShare.status].label}
              </Badge>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Token Prefix</span>
              <span className="font-mono text-navy-900 dark:text-slate-100">{detailShare.token_prefix}••••</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">File Size</span>
              <span className="text-navy-900 dark:text-slate-100">{formatBytes(detailShare.size_bytes)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Access Count</span>
              <span className="font-semibold text-navy-900 dark:text-slate-100">{detailShare.access_count}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Last Accessed</span>
              <span className="text-navy-900 dark:text-slate-100">
                {detailShare.last_accessed_at
                  ? new Date(detailShare.last_accessed_at).toLocaleString()
                  : "Never"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Permission Mode</span>
              <Badge variant={detailShare.permission_mode === "view_only" ? "warning" : "accent"}>
                {detailShare.permission_mode === "view_only"
                  ? `View Only (${detailShare.view_duration_minutes ?? 15}m window)`
                  : "View & Download"}
              </Badge>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Recipient Restriction</span>
              <span className="break-all text-navy-900 dark:text-slate-100">
                {detailShare.recipient_email ?? "Any bearer of link"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-vault-muted">Expires At</span>
              <span className="text-navy-900 dark:text-slate-100">
                {new Date(detailShare.expires_at).toLocaleString()}
              </span>
            </div>
            {detailShare.revoked_at ? (
              <div className="flex justify-between gap-2">
                <span className="text-vault-muted">Revoked At</span>
                <span className="text-red-700">
                  {new Date(detailShare.revoked_at).toLocaleString()}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
