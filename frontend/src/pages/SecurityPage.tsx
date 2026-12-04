import { useOutletContext } from "react-router-dom";
import {
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  MonitorSmartphone,
  ShieldCheck,
  UserCheck,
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
import type { AppShellContext } from "@/layouts/AppShellLayout";

export function SecurityPage() {
  const { openModuleDialog, healthState } = useOutletContext<AppShellContext>();

  return (
    <div className="space-y-6">
      {/* Security Overview Banner Card */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Zero-Trust Security Overview</CardTitle>
            <CardDescription>
              Foundational isolation controls active in Module 1 and roadmap milestones
            </CardDescription>
          </div>
          <Badge variant="accent">Local-First Mode</Badge>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <Database className="h-4 w-4 text-electric-600" />
              <Badge variant="success">Configured</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900">
              Private MinIO Object Bucket
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Bucket <code className="font-mono">cloudvault-private</code> enforces{" "}
              <code className="font-mono">anonymous=none</code>. AWS S3 &amp; AWS KMS will
              be integrated in later phases.
            </p>
          </div>

          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <ShieldCheck className="h-4 w-4 text-electric-600" />
              <Badge variant={healthState === "online" ? "success" : "warning"}>
                {healthState === "online" ? "API Active" : "API Offline"}
              </Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900">
              API Boundary &amp; Telemetry
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Strict CORS origins, centralized JSON exception envelopes, and per-request{" "}
              <code className="font-mono">X-Request-ID</code> tracing are active.
            </p>
          </div>

          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <Badge variant="preview">Module 2+</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900">
              Zero-Trust Auth &amp; Key Management
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Password hashing, token verification, RBAC policies, and KMS envelope encryption
              remain disabled until Module 2+.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Account & Session Security Sections */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Account Security</CardTitle>
              <CardDescription>
                Identity verification and credential controls
              </CardDescription>
            </div>
            <Badge variant="preview">Placeholder Shell</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3.5">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-white">
                  <UserCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    Authentication Status
                  </p>
                  <p className="text-xs text-vault-muted">
                    No fake login active — user registration &amp; auth arrive in Module 2
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <Lock className="h-3.5 w-3.5 text-vault-muted" />
                  Multi-Factor Authentication (MFA)
                </span>
                <Badge variant="neutral">Pending Module 2</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <KeyRound className="h-3.5 w-3.5 text-vault-muted" />
                  Personal Encryption Key Rotation
                </span>
                <Badge variant="neutral">Pending Later Module</Badge>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => openModuleDialog("Configure Account Security", "Module 2 (Auth)")}
            >
              Configure Security Policy
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Session Governance</CardTitle>
              <CardDescription>
                Active device sessions and revocation posture
              </CardDescription>
            </div>
            <Badge variant="neutral">0 Active Sessions</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-dashed border-slate-300 bg-porcelain-50 p-5 text-center">
              <MonitorSmartphone className="mx-auto h-6 w-6 text-navy-800" />
              <p className="mt-2.5 text-sm font-semibold text-navy-900">
                No authenticated user sessions yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-vault-muted">
                Once authentication is implemented, active device sessions, Redis token
                revocation, and IP audit metadata will appear here.
              </p>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-vault-border bg-white px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-vault-body">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Secrets excluded from source control (.env ignored)
              </span>
              <span className="font-mono text-vault-muted">Verified</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
