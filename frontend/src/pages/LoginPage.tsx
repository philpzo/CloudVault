import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, Lock, Mail } from "lucide-react";
import { GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";

interface LocationState {
  from?: string | { pathname?: string };
}

function resolveRedirectTarget(state: unknown): string {
  const rawFrom = (state as LocationState | null)?.from;
  const candidate =
    typeof rawFrom === "string"
      ? rawFrom
      : typeof rawFrom === "object" && rawFrom !== null
        ? rawFrom.pathname
        : undefined;
  if (candidate && candidate.startsWith("/") && !candidate.startsWith("//")) {
    return candidate;
  }
  return "/app";
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isInitializing } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const destination = resolveRedirectTarget(location.state);

  if (!isInitializing && isAuthenticated) {
    return <Navigate to={destination} replace />;
  }

  function validateForm(): boolean {
    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!password) {
      errors.password = "Password is required.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(destination, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
      } else {
        setServerError("Unable to reach CloudVault authentication service.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-center bg-porcelain-50 px-4 py-14 sm:px-6">
      <div className="absolute right-4 top-4">
        <ScreenTypeSelector variant="compact" />
      </div>
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="focus:outline-none">
            <CloudVaultLogo size="lg" />
          </Link>
          <p className="mt-2 text-xs font-medium text-vault-muted">
            Your Files. Your Control. Your Secure Cloud.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Sign in to CloudVault</CardTitle>
            <CardDescription>
              Access your private zero-trust workspace with your account credentials.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 space-y-3">
              <GoogleContinueButton nextPath={destination} />
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-vault-border" />
                <span className="mx-3 shrink-0 text-[11px] uppercase tracking-wider text-vault-muted">
                  or continue with email
                </span>
                <div className="flex-grow border-t border-vault-border" />
              </div>
            </div>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {serverError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              ) : null}

              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldErrors.email}
                leadingIcon={<Mail className="h-4 w-4" />}
                disabled={isSubmitting}
                required
              />

              <Input
                label="Password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                leadingIcon={<Lock className="h-4 w-4" />}
                disabled={isSubmitting}
                required
              />

              <div className="flex justify-end">
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-electric-600 hover:underline dark:text-blue-400"
                >
                  Forgot password?
                </Link>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
              >
                {isSubmitting ? "Signing in..." : "Sign In"}
                {!isSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>

            <div className="mt-5 border-t border-vault-border pt-4 text-center text-xs text-vault-muted">
              Need a CloudVault account?{" "}
              <Link
                to="/register"
                state={location.state}
                className="font-semibold text-electric-600 hover:text-electric-700 dark:text-blue-400"
              >
                Create an account
              </Link>
            </div>
          </CardContent>
        </Card>
        <p className="text-center text-[11px] text-vault-muted">
          CloudVault — A product by <span className="font-semibold text-philpzo-burgundy dark:text-[#E5A4BC]">PHILPZO</span> · THINK BEYOND. CREATE BEYOND.
        </p>
      </div>
    </div>
  );
}
