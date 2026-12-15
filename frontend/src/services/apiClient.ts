import type { ApiErrorEnvelope, ValidationErrorDetail } from "@/types/api";

const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? "http://localhost:8000/api/v1"
  : "/api/v1";
const CSRF_COOKIE_NAME = "cloudvault_csrf_token";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: ValidationErrorDetail[];

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: ValidationErrorDetail[],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return (configured && configured.trim().length > 0 ? configured : DEFAULT_API_BASE_URL).replace(
    /\/+$/,
    "",
  );
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const cookies = document.cookie.split(";");
  for (const part of cookies) {
    const [rawKey, ...rawValueParts] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rawValueParts.join("="));
    }
  }
  return null;
}

export function getCsrfToken(): string | null {
  return readCookie(CSRF_COOKIE_NAME);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string | null;
  includeCsrf?: boolean;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    const message = data?.error?.message ?? `Request failed with status ${response.status}`;
    const code = data?.error?.code ?? `HTTP_${response.status}`;
    const details = data?.error?.details;
    return new ApiError(message, response.status, code, details);
  } catch {
    return new ApiError(`Request failed with status ${response.status}`, response.status);
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  if (options.includeCsrf) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const response = await fetch(`${getApiBaseUrl()}${normalizedPath}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: options.credentials ?? "include",
    signal: options.signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

export async function apiGet<T>(
  path: string,
  signal?: AbortSignal,
  accessToken?: string | null,
): Promise<T> {
  return apiRequest<T>(path, { method: "GET", signal, accessToken });
}
