import { apiRequest } from "@/services/apiClient";
import type {
  AuthTokenResponse,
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
