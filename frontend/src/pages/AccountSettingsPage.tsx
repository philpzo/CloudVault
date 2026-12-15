import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { AlertCircle, CheckCircle2, MailCheck, Monitor, ShieldCheck, UserCheck } from "lucide-react";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/hooks/useAuth";
import type { AppShellContext } from "@/layouts/AppShellLayout";
import { ApiError } from "@/services/apiClient";
import { changeUserPassword, requestEmailVerification } from "@/services/authService";

export function AccountSettingsPage() {
  const { accessToken, logout } = useAuth();
  const { user } = useOutletContext<AppShellContext>();

  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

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

  async function handleUpdatePassword(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setPwError(null);
    setPwSuccess(null);
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwLoading(true);
    try {
      const res = await changeUserPassword(
        accessToken,
        user.has_password ? currentPassword : undefined,
        newPassword,
        confirmPassword,
      );
      setPwSuccess(res.message);
      await logout();
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : "Unable to update password.");
    } finally {
      setPwLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
            Screen Type &amp; Appearance
          </CardTitle>
          <CardDescription>
            Choose how CloudVault looks on your device—Light, Dark, or System Default.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ScreenTypeSelector variant="cards" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profile &amp; Verified Identity</CardTitle>
          <CardDescription>
            Your verified email determines which shared files and invitations unlock for your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vault-border bg-porcelain-50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-philpzo-burgundy text-white">
                <UserCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy-900 dark:text-slate-100">{user.full_name}</p>
                <p className="truncate text-xs text-vault-muted">{user.email}</p>
              </div>
            </div>
            <Badge variant={user.email_verified ? "success" : "warning"}>
              {user.email_verified ? "Verified" : "Unverified"}
            </Badge>
          </div>

          {!user.email_verified ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <MailCheck className="h-4 w-4 shrink-0" />
                Verify your email address to activate pending invitations.
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleSendVerification()}
                isLoading={verifyLoading}
              >
                Send Link
              </Button>
            </div>
          ) : null}

          {verifyNotice ? <p className="text-xs text-electric-700">{verifyNotice}</p> : null}

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-vault-border px-3.5 py-2.5">
              <span className="text-vault-body">Sign-In Methods</span>
              <span className="font-semibold capitalize text-navy-900 dark:text-slate-100">
                {(user.auth_providers && user.auth_providers.length > 0
                  ? user.auth_providers
                  : ["password"]
                ).join(", ")}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-vault-border px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-vault-body">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Member Since
              </span>
              <span className="font-medium text-navy-900 dark:text-slate-100">
                {new Date(user.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {user.has_password === false ? "Create Local Password" : "Change Password"}
          </CardTitle>
          <CardDescription>
            Choose a strong password with at least 10 characters, uppercase, lowercase, number, and symbol.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleUpdatePassword(e)} className="space-y-3.5">
            {user.has_password !== false ? (
              <div>
                <label htmlFor="acc-cur-pw" className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200">
                  Current Password
                </label>
                <Input
                  id="acc-cur-pw"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={pwLoading}
                />
              </div>
            ) : null}
            <div>
              <label htmlFor="acc-new-pw" className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200">
                New Password
              </label>
              <Input
                id="acc-new-pw"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={pwLoading}
              />
            </div>
            <div>
              <label htmlFor="acc-conf-pw" className="mb-1 block text-xs font-medium text-navy-800 dark:text-slate-200">
                Confirm New Password
              </label>
              <Input
                id="acc-conf-pw"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={pwLoading}
              />
            </div>

            {pwError ? (
              <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{pwError}</span>
              </div>
            ) : pwSuccess ? (
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{pwSuccess}</span>
              </div>
            ) : null}

            <Button type="submit" size="sm" isLoading={pwLoading}>
              Save Password
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
