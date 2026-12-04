import { useOutletContext } from "react-router-dom";
import { Clock, Link2, Plus, ShieldOff } from "lucide-react";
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
import { PREVIEW_SHARES } from "@/data/demoPreview";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import type { ShareLinkStatus } from "@/types/ui";

const STATUS_BADGE_MAP: Record<
  ShareLinkStatus,
  { label: string; variant: "success" | "warning" | "danger" | "neutral" }
> = {
  active: { label: "Active", variant: "success" },
  expiring: { label: "Expiring Soon", variant: "warning" },
  revoked: { label: "Revoked", variant: "danger" },
  expired: { label: "Expired", variant: "neutral" },
};

export function SharingPage() {
  const { showPreviewData, openModuleDialog } = useOutletContext<AppShellContext>();

  return (
    <div className="space-y-5">
      {/* Header & Lifecycle Legend */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-navy-900">
              Share Link Lifecycle &amp; Controls
            </h2>
            <p className="mt-1 text-xs text-vault-muted">
              Tokens enforce TTL expiration, permission scoping, and instant zero-trust revocation.
            </p>
          </div>
          <Button
            size="md"
            onClick={() => openModuleDialog("Create Share Link", "Module 4 (Sharing)")}
          >
            <Plus className="h-4 w-4" />
            Create Share Link
          </Button>
        </CardContent>
      </Card>

      {/* Expiry & Status Visualizations */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Active Windows</CardDescription>
              <Badge variant="success">Active</Badge>
            </div>
            <CardTitle className="text-xl">
              {showPreviewData ? "1" : "0"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Expiring &lt; 24h</CardDescription>
              <Badge variant="warning">Expiring Soon</Badge>
            </div>
            <CardTitle className="text-xl">
              {showPreviewData ? "1" : "0"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Revoked / Disabled</CardDescription>
              <Badge variant="danger">Revoked</Badge>
            </div>
            <CardTitle className="text-xl">
              {showPreviewData ? "1" : "0"}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Shared Links List or Empty State */}
      {showPreviewData ? (
        <Card>
          <CardHeader>
            <CardTitle>Shared Links Layout Preview</CardTitle>
            <CardDescription>
              Illustrative link token structure, expiration windows, and revocation states
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-vault-border/70 p-0">
            {PREVIEW_SHARES.map((share) => {
              const badge = STATUS_BADGE_MAP[share.status];
              return (
                <div
                  key={share.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-navy-900">
                        {share.resourceName}
                      </span>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      <Badge variant="preview">Sample</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-vault-muted">
                      <span className="font-mono">{share.tokenPreview}</span>
                      <span>{share.permission}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {share.expiresLabel}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={share.status === "revoked"}
                    onClick={() => openModuleDialog("Revoke Share Link", "Module 4 (Sharing)")}
                  >
                    <ShieldOff className="h-3.5 w-3.5" />
                    {share.status === "revoked" ? "Revoked" : "Revoke Link"}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={<Link2 className="h-5 w-5" />}
          title="No active share links"
          badgeText="Module 1 Empty State"
          description="Generate time-limited, zero-trust sharing URLs with explicit permissions and instant revocation once the Sharing module is implemented."
          action={
            <Button
              size="sm"
              onClick={() => openModuleDialog("Create Share Link", "Module 4 (Sharing)")}
            >
              <Plus className="h-3.5 w-3.5" />
              Create Share Link
            </Button>
          }
        />
      )}
    </div>
  );
}
