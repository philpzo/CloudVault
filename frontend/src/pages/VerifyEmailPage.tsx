import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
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
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import { confirmEmailVerification } from "@/services/authService";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const { accessToken, reloadProfile } = useAuth();
  const token = searchParams.get("token") ?? "";
  const triggeredRef = useRef(false);

  const [statusState, setStatusState] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email address...");

  useEffect(() => {
    if (triggeredRef.current) return;
    triggeredRef.current = true;

    if (!token) {
      setStatusState("error");
      setMessage("Verification token is missing.");
      return;
    }

    confirmEmailVerification(token)
      .then((user) => {
        setStatusState("success");
        setMessage(
          `Email address ${user.email} is now verified. Any pending shared invitations have been unlocked.`,
        );
        if (accessToken) {
          void reloadProfile();
        }
      })
      .catch((err) => {
        setStatusState("error");
        setMessage(
          err instanceof ApiError ? err.message : "Unable to verify this link.",
        );
      });
  }, [accessToken, reloadProfile, token]);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-porcelain-50 px-4 py-14 dark:bg-[#0C0A0C]">
      <VaultAmbientVFX variant="auth" />
      <div className="absolute right-4 top-4 z-10">
        <ScreenTypeSelector variant="compact" />
      </div>
      <Card className="relative z-10 w-full max-w-md shadow-elevated border-0 bg-[#FCFBF8]/95 dark:bg-[#151115]/90 backdrop-blur-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
            {statusState === "success" ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            ) : statusState === "error" ? (
              <AlertCircle className="h-5 w-5 text-red-400" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-electric-400" />
            )}
          </div>
          <CardTitle>
            {statusState === "success"
              ? "Email Verified"
              : statusState === "error"
                ? "Verification Failed"
                : "Verifying Email"}
          </CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3">
          {statusState === "loading" ? (
            <Loader2 className="h-5 w-5 animate-spin text-electric-600" />
          ) : (
            <div className="flex w-full flex-col gap-2">
              <Link to={accessToken ? "/app/shared-with-me" : "/login"} className="block">
                <Button className="w-full">
                  {accessToken ? "Open Shared with Me" : "Sign In to CloudVault"}
                </Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
