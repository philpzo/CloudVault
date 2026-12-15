import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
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
  const { user } = useOutletContext<AppShellContext>();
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
      setVerifyNotice(err instanceof ApiError ? err.message : "Failed to send verification link.");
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
      {/* Customer Security & Privacy Guarantees */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Security &amp; Privacy</CardTitle>
            <CardDescription>
              How CloudVault protects your files, folders, and shared access links
            </CardDescription>
          </div>
          <Badge variant="success">Private by Default</Badge>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <Lock className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
              <Badge variant="success">Private</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900 dark:text-slate-100">
              Private File Isolation
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Files you upload are never publicly browsable. Only you and recipients you explicitly authorize can open them.
            </p>
          </div>

          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <Users className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
              <Badge variant="accent">Controlled</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900 dark:text-slate-100">
              Recipient &amp; Timer Enforcement
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              View-Only links block downloads and enforce an independent 15-minute window starting on each recipient&apos;s first open.
            </p>
          </div>

          <div className="rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex items-center justify-between">
              <KeyRound className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
              <Badge variant="success">Protected</Badge>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-navy-900 dark:text-slate-100">
              Account &amp; Link Revocation
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-vault-muted">
              Revoking a share link blocks access right away, and changing your password signs out older browser sessions automatically.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Account Identity & Activity Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-col gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Identity &amp; Verification</CardTitle>
              <CardDescription>
                Your verified account identity used for receiving shared files
              </CardDescription>
            </div>
            <Badge variant={user.email_verified ? "success" : "warning"}>
              {user.email_verified ? "Verified" : "Unverified"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-vault-border bg-porcelain-50 p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-philpzo-burgundy text-white">
                  <UserCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">
                    {user.full_name}
                  </p>
                  <p className="truncate text-xs text-vault-muted">{user.email}</p>
                </div>
              </div>
              <Badge variant="neutral">{user.account_status}</Badge>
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
                  Send Verification Link
                </Button>
              </div>
            ) : null}

            {verifyNotice ? (
              <p className="text-xs text-electric-700">{verifyNotice}</p>
            ) : null}

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Sign-In Methods Enabled
                </span>
                <span className="font-medium capitalize text-navy-900 dark:text-slate-100">
                  {(user.auth_providers && user.auth_providers.length > 0
                    ? user.auth_providers
                    : ["password"]
                  ).join(", ")}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-vault-border px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-vault-body">
                  <ShieldAlert className="h-3.5 w-3.5 text-philpzo-burgundy" />
                  Blocked Access Attempts
                </span>
                <Badge variant={deniedCount > 0 || warningCount > 0 ? "warning" : "success"}>
                  {deniedCount} blocked • {warningCount} notices
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {user.has_password === false ? "Set Account Password" : "Change Password"}
            </CardTitle>
            <CardDescription>
              Updating your password protects your account and closes older sessions across devices.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3.5">
              {user.has_password !== false ? (
                <div>
                  <label
                    htmlFor="current-password"
                    className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200"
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
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200"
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
                    className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200"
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
              </div>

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
                <p className="text-[11px] text-vault-muted">
                  Minimum 10 characters with uppercase, lowercase, number, and special symbol.
                </p>
              )}
              <Button type="submit" size="sm" isLoading={passwordLoading}>
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
