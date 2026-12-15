import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, Lock, Mail, User } from "lucide-react";
import { GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePasswordClient(password: string): string | undefined {
  if (password.length < 10) return "Password must be at least 10 characters long.";
  if (!/[A-Z]/.test(password)) return "Include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Include at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Include at least one special character.";
  return undefined;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { register, isAuthenticated, isInitializing } = useAuth();
  const locationState = location.state as {
    from?: string | { pathname?: string };
  } | null;
  const rawFrom = locationState?.from;
  const candidateFrom =
    typeof rawFrom === "string"
      ? rawFrom
      : typeof rawFrom === "object" && rawFrom !== null
        ? rawFrom.pathname
        : undefined;
  const redirectTarget =
    candidateFrom &&
    candidateFrom.startsWith("/") &&
    !candidateFrom.startsWith("//")
      ? candidateFrom
      : "/app";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isInitializing && isAuthenticated) {
    return <Navigate to={redirectTarget} replace />;
  }

  function validateForm(): boolean {
    const errors: typeof fieldErrors = {};
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      errors.fullName = "Full name must be at least 2 characters.";
    }

    if (!trimmedEmail) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    const pwError = validatePasswordClient(password);
    if (pwError) {
      errors.password = pwError;
    }

    if (confirmPassword !== password) {
      errors.confirmPassword = "Passwords do not match.";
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
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        confirm_password: confirmPassword,
      });
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.details && error.details.length > 0) {
          const nextFieldErrors: typeof fieldErrors = {};
          for (const detail of error.details) {
            const key = detail.loc?.[detail.loc.length - 1];
            if (key === "full_name" && detail.msg) nextFieldErrors.fullName = detail.msg;
            if (key === "email" && detail.msg) nextFieldErrors.email = detail.msg;
            if (key === "password" && detail.msg) nextFieldErrors.password = detail.msg;
          }
          if (Object.keys(nextFieldErrors).length > 0) {
            setFieldErrors(nextFieldErrors);
          }
          setServerError(error.details[0]?.msg || error.message);
        } else {
          setServerError(error.message);
        }
      } else {
        setServerError("Unable to reach CloudVault registration service.");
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
            Create your zero-trust CloudVault account
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Create account</CardTitle>
            <CardDescription>
              Passwords are protected with Argon2id hashing and short-lived JWT sessions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 space-y-3">
              <GoogleContinueButton nextPath={redirectTarget} />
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
                label="Full name"
                type="text"
                autoComplete="name"
                placeholder="Sujan S"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                error={fieldErrors.fullName}
                leadingIcon={<User className="h-4 w-4" />}
                disabled={isSubmitting}
                required
              />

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
                autoComplete="new-password"
                placeholder="Min 10 chars, upper, lower, digit, symbol"
                hint="At least 10 characters with uppercase, lowercase, number, and special symbol."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                leadingIcon={<Lock className="h-4 w-4" />}
                disabled={isSubmitting}
                required
              />

              <Input
                label="Confirm password"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={fieldErrors.confirmPassword}
                leadingIcon={<Lock className="h-4 w-4" />}
                disabled={isSubmitting}
                required
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
              >
                {isSubmitting ? "Creating account..." : "Create Account"}
                {!isSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>

            <div className="mt-5 border-t border-vault-border pt-4 text-center text-xs text-vault-muted">
              Already have an account?{" "}
              <Link
                to="/login"
                state={location.state}
                className="font-semibold text-electric-600 hover:text-electric-700 dark:text-blue-400"
              >
                Sign in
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
