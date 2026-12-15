import { apiRequest } from "@/services/apiClient";
import type {
  ActionMessageResponse,
  AuthProvidersResponse,
  AuthTokenResponse,
  GoogleAuthStartResponse,
  GoogleAuthTokenResponse,
  LoginPayload,
  RegisterPayload,
  UserProfile,
} from "@/types/api";

export async function registerAccount(payload: RegisterPayload): Promise<AuthTokenResponse> {
  return apiRequest<AuthTokenResponse>("/auth/register", {
    method: "POST",
    body: payload,
    credentials: "include",
  });
}

export async function loginAccount(payload: LoginPayload): Promise<AuthTokenResponse> {
  return apiRequest<AuthTokenResponse>("/auth/login", {
    method: "POST",
    body: payload,
    credentials: "include",
  });
}

export async function refreshAccessSession(): Promise<AuthTokenResponse> {
  return apiRequest<AuthTokenResponse>("/auth/refresh", {
    method: "POST",
    includeCsrf: true,
    credentials: "include",
  });
}

export async function logoutAccount(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/logout", {
    method: "POST",
    includeCsrf: true,
    credentials: "include",
  });
}

export async function fetchCurrentUser(accessToken: string): Promise<UserProfile> {
  return apiRequest<UserProfile>("/auth/me", {
    method: "GET",
    accessToken,
    credentials: "include",
  });
}

export async function fetchAuthProviders(): Promise<AuthProvidersResponse> {
  return apiRequest<AuthProvidersResponse>("/auth/providers", {
    method: "GET",
    credentials: "include",
  });
}

export async function startGoogleOAuth(nextPath?: string): Promise<GoogleAuthStartResponse> {
  return apiRequest<GoogleAuthStartResponse>("/auth/google/start", {
    method: "POST",
    body: nextPath ? { next_path: nextPath } : {},
    credentials: "include",
  });
}

export async function completeGoogleOAuth(
  code: string,
  state: string,
): Promise<GoogleAuthTokenResponse> {
  return apiRequest<GoogleAuthTokenResponse>("/auth/google/callback", {
    method: "POST",
    body: { code, state },
    credentials: "include",
  });
}

export async function requestEmailVerification(
  accessToken: string,
): Promise<ActionMessageResponse> {
  return apiRequest<ActionMessageResponse>("/auth/verify-email/request", {
    method: "POST",
    accessToken,
    credentials: "include",
  });
}

export async function confirmEmailVerification(token: string): Promise<UserProfile> {
  return apiRequest<UserProfile>("/auth/verify-email/confirm", {
    method: "POST",
    body: { token },
    credentials: "include",
  });
}

export async function requestPasswordReset(email: string): Promise<ActionMessageResponse> {
  return apiRequest<ActionMessageResponse>("/auth/forgot-password", {
    method: "POST",
    body: { email },
    credentials: "include",
  });
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
  confirmPassword: string,
): Promise<ActionMessageResponse> {
  return apiRequest<ActionMessageResponse>("/auth/reset-password", {
    method: "POST",
    body: {
      token,
      new_password: newPassword,
      confirm_password: confirmPassword,
    },
    credentials: "include",
  });
}

export async function changeUserPassword(
  accessToken: string,
  currentPassword: string | undefined,
  newPassword: string,
  confirmPassword: string,
): Promise<ActionMessageResponse> {
  return apiRequest<ActionMessageResponse>("/auth/change-password", {
    method: "POST",
    accessToken,
    body: {
      current_password: currentPassword || null,
      new_password: newPassword,
      confirm_password: confirmPassword,
    },
    credentials: "include",
  });
}
