import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";

export function GoogleCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeGoogleLogin } = useAuth();
  const executedRef = useRef(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (executedRef.current) return;
    executedRef.current = true;

    const oauthError = searchParams.get("error");
    if (oauthError) {
      setErrorMessage("Google sign-in was cancelled or denied.");
      return;
    }

    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code || !state) {
      setErrorMessage("Missing Google authorization parameters.");
      return;
    }

    completeGoogleLogin(code, state)
      .then((res) => {
        const target =
          res.next_path && res.next_path.startsWith("/") && !res.next_path.startsWith("//")
            ? res.next_path
            : "/app";
        navigate(target, { replace: true });
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage("Failed to complete Google authentication.");
        }
      });
  }, [completeGoogleLogin, navigate, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-porcelain-50 px-4 py-12">
      <Card className="w-full max-w-md shadow-elevated">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
            {errorMessage ? (
              <AlertCircle className="h-5 w-5 text-red-400" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-electric-400" />
            )}
          </div>
          <CardTitle>
            {errorMessage ? "Google Sign-In Failed" : "Completing Google Sign-In"}
          </CardTitle>
          <CardDescription>
            {errorMessage
              ? "Your identity token could not be verified."
              : "Verifying your Google identity and establishing a zero-trust session."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4">
          {errorMessage ? (
            <>
              <div
                role="alert"
                className="w-full rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              >
                {errorMessage}
              </div>
              <Link to="/login" className="w-full">
                <Button className="w-full">Back to Sign In</Button>
              </Link>
            </>
          ) : (
            <div className="flex items-center gap-2.5 py-4 text-sm text-vault-muted">
              <Loader2 className="h-4 w-4 animate-spin text-electric-600" />
              <span>Validating OpenID Connect credentials...</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
