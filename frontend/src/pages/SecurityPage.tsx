import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  MailCheck,
  MonitorSmartphone,
  ShieldAlert,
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
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/hooks/useAuth";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { ApiError } from "@/services/apiClient";
import { changeUserPassword, requestEmailVerification } from "@/services/authService";
import { fetchPaginatedActivity } from "@/services/dashboardService";
import type { ActivityLogItem } from "@/types/api";

export function SecurityPage() {
  const { accessToken, logout } = useAuth();
  const { user, healthState } = useOutletContext<AppShellContext>();
  const [securityEvents, setSecurityEvents] = useState<ActivityLogItem[]>([]);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    fetchPaginatedActivity(accessToken, { page_size: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setSecurityEvents(
            res.items.filter(
              (item) => item.category === "security" || item.outcome === "denied",
            ),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSecurityEvents([]);
        }
      });
    return () => controller.abort();
  }, [accessToken]);

  const deniedCount = securityEvents.filter((e) => e.outcome === "denied").length;
  const warningCount = securityEvents.filter((e) => e.outcome === "warning").length;

  async function handleSendVerification() {
    if (!accessToken) return;
    setVerifyLoading(true);
    setVerifyNotice(null);
    try {
      const res = await requestEmailVerification(accessToken);
      setVerifyNotice(res.message);
    } catch (err) {
      setVerifyNotice(err instanceof ApiError ? err.message : "Failed to send verification email.");
    } finally {
      setVerifyLoading(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setPasswordError(null);
    setPasswordSuccess(null);
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setPasswordLoading(true);
    try {
      const res = await changeUserPassword(
        accessToken,
        user.has_password ? currentPassword : undefined,
        newPassword,
        confirmPassword,
      );
      setPasswordSuccess(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await logout();
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Unable to update password.");
    } finally {
      setPasswordLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Security Overview Banner Card */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Zero-Trust Security &amp; Access Control</CardTitle>
            <CardDescription>
              Deny-by-default central permission engine, IDOR defense, and storage isolation
            </CardDescription>
          </div>
          <Badge variant="success">Zero-Trust Enforced</Badge>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <Database className="h-4 w-4 text-electric-600" />
              <Badge variant="success">Private</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900">
              Private MinIO Bucket &amp; Signed TTL
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Bucket <code className="font-mono">cloudvault-private</code> enforces{" "}
              <code className="font-mono">anonymous=none</code>. Presigned URLs are capped at
              short expiration windows after authorization.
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
              Deny-by-Default Permission Engine
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Every <code className="font-mono">read</code>, <code className="font-mono">upload</code>,{" "}
              <code className="font-mono">download</code>, <code className="font-mono">rename</code>,{" "}
              <code className="font-mono">move</code>, <code className="font-mono">delete</code>, and{" "}
              <code className="font-mono">share</code> action checks ownership &amp; active grants.
            </p>
          </div>

          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <KeyRound className="h-4 w-4 text-electric-600" />
              <Badge variant="success">Enforced</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900">
              Argon2id &amp; JWT Rotation
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Access JWTs stay strictly in memory, refresh tokens rotate in{" "}
              <code className="font-mono">HttpOnly</code> cookies, and extra client ID fields are rejected.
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
                Verified identity and authorization posture
              </CardDescription>
            </div>
            <Badge variant="success">{user.account_status}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                  <UserCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-900">
                    {user.full_name}
                  </p>
                  <p className="truncate text-xs text-vault-muted">{user.email}</p>
                </div>
              </div>
              <Badge variant={user.email_verified ? "success" : "warning"}>
                {user.email_verified ? "Verified" : "Unverified"}
              </Badge>
            </div>

            {!user.email_verified ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <span className="inline-flex items-center gap-1.5">
                  <MailCheck className="h-3.5 w-3.5 shrink-0" />
                  Verify your email to unlock pending share invitations.
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSendVerification()}
                  isLoading={verifyLoading}
                >
                  Resend Link
                </Button>
              </div>
            ) : null}

            {verifyNotice ? (
              <p className="text-xs text-electric-700">{verifyNotice}</p>
            ) : null}

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  Linked Sign-In Methods
                </span>
                <span className="font-medium text-navy-900">
                  {(user.auth_providers && user.auth_providers.length > 0
                    ? user.auth_providers
                    : ["password"]
                  ).join(", ")}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  Password Hashing Algorithm
                </span>
                <Badge variant="success">Argon2id</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <ShieldAlert className="h-3.5 w-3.5 text-electric-600" />
                  Recorded Security Denials / Alerts
                </span>
                <Badge variant={deniedCount > 0 || warningCount > 0 ? "warning" : "success"}>
                  {deniedCount} denied • {warningCount} alerts
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Session &amp; Audit Governance</CardTitle>
              <CardDescription>
                Zero-trust verification guarantees
              </CardDescription>
            </div>
            <Badge variant="success">Active Session</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-vault-border bg-porcelain-50 p-4">
              <div className="flex items-center gap-3">
                <MonitorSmartphone className="h-5 w-5 text-electric-600" />
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    Current Browser Session
                  </p>
                  <p className="text-xs text-vault-muted">
                    Identity derived solely from validated JWT claims; forged owner/object keys rejected.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-vault-border bg-white px-3.5 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-vault-body">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Refresh token reuse detection &amp; revocation
                </span>
                <span className="font-mono text-vault-muted">Active</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-vault-border bg-white px-3.5 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-vault-body">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Suspicious repeated-failure detection &amp; audit logging
                </span>
                <span className="font-mono text-vault-muted">Enforced</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      {/* Change / Set Password Card */}
      <Card>
        <CardHeader>
          <CardTitle>
            {user.has_password === false ? "Set Local Password" : "Change Account Password"}
          </CardTitle>
          <CardDescription>
            Updating your password revokes all existing refresh sessions and requires signing in again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleChangePassword(e)} className="grid gap-4 md:grid-cols-3">
            {user.has_password !== false ? (
              <div>
                <label
                  htmlFor="current-password"
                  className="mb-1.5 block text-xs font-medium text-navy-800"
                >
                  Current Password
                </label>
                <Input
                  id="current-password"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={passwordLoading}
                />
              </div>
            ) : null}
            <div>
              <label
                htmlFor="new-password"
                className="mb-1.5 block text-xs font-medium text-navy-800"
              >
                New Password
              </label>
              <Input
                id="new-password"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={passwordLoading}
              />
            </div>
            <div>
              <label
                htmlFor="confirm-new-password"
                className="mb-1.5 block text-xs font-medium text-navy-800"
              >
                Confirm New Password
              </label>
              <Input
                id="confirm-new-password"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={passwordLoading}
              />
            </div>

            <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-3">
              {passwordError ? (
                <div className="flex items-center gap-2 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              ) : passwordSuccess ? (
                <div className="flex items-center gap-2 text-xs text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              ) : (
                <span className="text-xs text-vault-muted">
                  Minimum 10 characters with uppercase, lowercase, digit, and symbol.
                </span>
              )}
              <Button type="submit" size="sm" isLoading={passwordLoading}>
                Update Password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
