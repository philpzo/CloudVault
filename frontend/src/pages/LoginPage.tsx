import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { VaultAmbientVFX } from "@/components/common/VaultAmbientVFX";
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

const VAULT_HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Zero-Trust Private Access",
    detail: "Every file remains private until you explicitly grant verified access.",
  },
  {
    icon: KeyRound,
    title: "Hardened Session Security",
    detail: "Short-lived JWT tokens paired with Argon2id credential protection.",
  },
  {
    icon: Lock,
    title: "Revocable Controlled Shares",
    detail: "Instant link expiration and recipient revocation from your workspace.",
  },
];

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
    <div className="relative min-h-screen bg-porcelain-50 dark:bg-[#0C0A0C] lg:grid lg:grid-cols-12">
      <VaultAmbientVFX variant="auth" />
      {/* Left Obsidian / Burgundy PHILPZO Vault Showcase */}
      <aside className="relative z-10 hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-[#161216] p-10 text-stone-100 lg:col-span-5 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-philpzo-burgundy/45 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-[#D6A84B]/10 blur-3xl"
        />

        <div className="relative">
          <Link to="/" className="inline-block focus:outline-none">
            <CloudVaultLogo size="lg" inverted showTagline />
          </Link>
        </div>

        <div className="relative space-y-8">
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D6A84B]">
              PHILPZO Private Vault
            </p>
            <h2 className="font-serif text-4xl font-semibold italic leading-tight text-white">
              Your Files. Your Control. Your Secure Cloud.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-stone-300">
              Architectural privacy for personal documents, confidential archives, and verified recipient sharing.
            </p>
          </div>

          <ul className="space-y-4">
            {VAULT_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.title}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-philpzo-burgundy/70 text-[#D6A84B]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs text-stone-400">{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative text-[11px] tracking-wider text-stone-400">
          PHILPZO · THINK BEYOND. CREATE BEYOND.
        </p>
      </aside>

      {/* Right Auth Column */}
      <main className="relative z-10 flex min-h-screen flex-col justify-center px-4 py-14 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ScreenTypeSelector variant="compact" />
        </div>

        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center lg:hidden">
            <Link to="/" className="focus:outline-none">
              <CloudVaultLogo size="lg" />
            </Link>
            <p className="mt-2 font-serif text-sm italic text-vault-muted">
              Your Files. Your Control. Your Secure Cloud.
            </p>
          </div>

          <Card className="shadow-elevated border-0 bg-[#FCFBF8]/95 dark:bg-[#151115]/90 backdrop-blur-md">
            <CardHeader>
              <CardTitle className="font-display text-xl">Sign in to CloudVault</CardTitle>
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
                    className="text-xs font-medium text-philpzo-burgundy hover:underline dark:text-[#D6A84B]"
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
                  className="font-semibold text-philpzo-burgundy hover:underline dark:text-[#D6A84B]"
                >
                  Create an account
                </Link>
              </div>
            </CardContent>
          </Card>

          <p className="text-center text-[11px] text-vault-muted">
            CloudVault — A product by{" "}
            <span className="font-semibold text-philpzo-burgundy dark:text-[#D6A84B]">PHILPZO</span> · THINK BEYOND. CREATE BEYOND.
          </p>
        </div>
      </main>
    </div>
  );
}
