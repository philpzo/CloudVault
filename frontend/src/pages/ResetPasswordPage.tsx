import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { VaultAmbientVFX } from "@/components/common/VaultAmbientVFX";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/services/apiClient";
import { resetPasswordWithToken } from "@/services/authService";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    if (!token) {
      setErrorMessage("Missing password reset token.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordWithToken(token, newPassword, confirmPassword);
      setSuccessMessage(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to reset password.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-porcelain-50 px-4 py-14 dark:bg-[#0C0A0C]">
      <VaultAmbientVFX variant="auth" />
      <div className="absolute right-4 top-4 z-10">
        <ScreenTypeSelector variant="compact" />
      </div>
      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white dark:bg-philpzo-burgundy">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-navy-900 dark:text-slate-100">CloudVault</span>
        </div>

        <Card className="shadow-elevated border-0 bg-[#FCFBF8]/95 dark:bg-[#151115]/90 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="text-xl">Choose a new password</CardTitle>
            <CardDescription>
              Use at least 10 characters with uppercase, lowercase, number, and symbol.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {successMessage ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
                <Link to="/login" className="block">
                  <Button className="w-full">Continue to Sign In</Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {errorMessage ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="mb-1.5 block text-xs font-medium text-navy-800 dark:text-slate-200"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-vault-muted" />
                    <Input
                      id="reset-new-password"
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="pl-9"
                      disabled={submitting}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="mb-1.5 block text-xs font-medium text-navy-800 dark:text-slate-200"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-vault-muted" />
                    <Input
                      id="reset-confirm-password"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-9"
                      disabled={submitting}
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full" isLoading={submitting}>
                  Update Password
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
