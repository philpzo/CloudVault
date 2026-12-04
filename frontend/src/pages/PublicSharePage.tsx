import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  AlertCircle,
  Clock,
  Download,
  FileText,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { CloudVaultLogo } from "@/components/common/CloudVaultLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import {
  downloadPublicShareFile,
  fetchPublicShareInfo,
} from "@/services/shareService";
import type { PublicShareInfo } from "@/types/api";
import { formatBytes } from "@/utils/format";

export function PublicSharePage() {
  const { token = "" } = useParams<{ token: string }>();
  const location = useLocation();
  const { accessToken, user, isInitializing } = useAuth();

  const [shareInfo, setShareInfo] = useState<PublicShareInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (isInitializing || !token) return;
    const controller = new AbortController();
    setIsLoading(true);
    setErrorStatus(null);
    setErrorMessage(null);

    fetchPublicShareInfo(token, accessToken, controller.signal)
      .then((info) => {
        if (!controller.signal.aborted) {
          setShareInfo(info);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setShareInfo(null);
        if (err instanceof ApiError) {
          setErrorStatus(err.status);
          setErrorMessage(err.message);
        } else {
          setErrorMessage("Unable to validate share link.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [token, accessToken, isInitializing]);

  async function handleDownload() {
    if (!shareInfo) return;
    setDownloading(true);
    setErrorMessage(null);
    try {
      await downloadPublicShareFile(token, shareInfo.filename, accessToken);
      setShareInfo((prev) =>
        prev ? { ...prev, access_count: prev.access_count + 1 } : prev,
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorStatus(err.status);
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to download shared file.");
      }
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-porcelain-50 px-4 py-12 sm:px-6">
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="focus:outline-none">
            <CloudVaultLogo size="lg" />
          </Link>
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-vault-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-electric-600" />
            Zero-Trust Controlled File Share
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Shared File Access</CardTitle>
            <CardDescription>
              Access is validated in real time against expiration and revocation state.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading || isInitializing ? (
              <LoadingState label="Validating share link..." rows={2} />
            ) : errorStatus === 401 ? (
              <div className="space-y-4 rounded-xl border border-electric-100 bg-electric-50/70 p-4 text-center">
                <Lock className="mx-auto h-6 w-6 text-electric-600" />
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    Recipient Verification Required
                  </p>
                  <p className="mt-1 text-xs text-vault-body">
                    {errorMessage ?? "Sign in with the authorized recipient email to access this file."}
                  </p>
                </div>
                <Link to="/login" state={{ from: location }}>
                  <Button size="sm" variant="primary" className="mt-2">
                    Sign In to Access
                  </Button>
                </Link>
              </div>
            ) : errorMessage && !shareInfo ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Share Unavailable</p>
                  <p className="mt-0.5">{errorMessage}</p>
                </div>
              </div>
            ) : shareInfo ? (
              <div className="space-y-4">
                {errorMessage ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                <div className="flex items-start justify-between gap-3 rounded-xl border border-vault-border bg-porcelain-50 p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-vault-border bg-white text-electric-600">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {shareInfo.filename}
                      </p>
                      <p className="text-xs text-vault-muted">
                        {formatBytes(shareInfo.size_bytes)} • {shareInfo.mime_type}
                      </p>
                    </div>
                  </div>
                  <Badge variant="success">Verified</Badge>
                </div>

                <div className="space-y-1.5 rounded-lg border border-vault-border bg-white p-3 text-xs text-vault-muted">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Expires
                    </span>
                    <span className="font-medium text-navy-900">
                      {new Date(shareInfo.expires_at).toLocaleString()}
                    </span>
                  </div>
                  {shareInfo.recipient_restricted && user ? (
                    <div className="flex items-center justify-between">
                      <span>Verified Recipient</span>
                      <span className="font-medium text-navy-900">{user.email}</span>
                    </div>
                  ) : null}
                </div>

                <Button
                  size="lg"
                  variant="primary"
                  className="w-full"
                  isLoading={downloading}
                  onClick={() => void handleDownload()}
                >
                  <Download className="h-4 w-4" />
                  {downloading ? "Streaming securely..." : "Download File"}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
