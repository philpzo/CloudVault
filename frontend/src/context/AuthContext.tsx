import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getCsrfToken } from "@/services/apiClient";
import {
  completeGoogleOAuth,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  refreshAccessSession,
  registerAccount,
} from "@/services/authService";
import type {
  GoogleAuthTokenResponse,
  LoginPayload,
  RegisterPayload,
  UserProfile,
} from "@/types/api";

export interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  completeGoogleLogin: (code: string, state: string) => Promise<GoogleAuthTokenResponse>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
  reloadProfile: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Access tokens are strictly retained in memory (never localStorage/sessionStorage).
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const refreshTimerRef = useRef<number | null>(null);

  const clearScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const clearAuthState = useCallback(() => {
    clearScheduledRefresh();
    setAccessToken(null);
    setUser(null);
  }, [clearScheduledRefresh]);

  const scheduleSilentRefresh = useCallback(
    (expiresInSeconds: number, refreshFn: () => Promise<string | null>) => {
      clearScheduledRefresh();
      // Refresh ~60s before expiry (minimum 10s delay) while user keeps tab open.
      const delayMs = Math.max((expiresInSeconds - 60) * 1000, 10_000);
      refreshTimerRef.current = window.setTimeout(() => {
        void refreshFn();
      }, delayMs);
    },
    [clearScheduledRefresh],
  );

  const refreshSession = useCallback(async (): Promise<string | null> => {
    try {
      const response = await refreshAccessSession();
      setAccessToken(response.access_token);
      setUser(response.user);
      scheduleSilentRefresh(response.expires_in, refreshSession);
      return response.access_token;
    } catch {
      clearAuthState();
      return null;
    }
  }, [clearAuthState, scheduleSilentRefresh]);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      const csrf = getCsrfToken();
      if (!csrf) {
        if (active) setIsInitializing(false);
        return;
      }
      try {
        const response = await refreshAccessSession();
        if (!active) return;
        setAccessToken(response.access_token);
        setUser(response.user);
        scheduleSilentRefresh(response.expires_in, refreshSession);
      } catch {
        if (!active) return;
        clearAuthState();
      } finally {
        if (active) setIsInitializing(false);
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
      clearScheduledRefresh();
    };
  }, [clearAuthState, clearScheduledRefresh, refreshSession, scheduleSilentRefresh]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<UserProfile> => {
      const response = await loginAccount(payload);
      setAccessToken(response.access_token);
      setUser(response.user);
      scheduleSilentRefresh(response.expires_in, refreshSession);
      return response.user;
    },
    [refreshSession, scheduleSilentRefresh],
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<UserProfile> => {
      const response = await registerAccount(payload);
      setAccessToken(response.access_token);
      setUser(response.user);
      scheduleSilentRefresh(response.expires_in, refreshSession);
      return response.user;
    },
    [refreshSession, scheduleSilentRefresh],
  );

  const completeGoogleLogin = useCallback(
    async (code: string, state: string): Promise<GoogleAuthTokenResponse> => {
      const response = await completeGoogleOAuth(code, state);
      setAccessToken(response.access_token);
      setUser(response.user);
      scheduleSilentRefresh(response.expires_in, refreshSession);
      return response;
    },
    [refreshSession, scheduleSilentRefresh],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutAccount();
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  const reloadProfile = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    const profile = await fetchCurrentUser(accessToken);
    setUser(profile);
  }, [accessToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      isInitializing,
      login,
      register,
      completeGoogleLogin,
      logout,
      refreshSession,
      reloadProfile,
    }),
    [
      user,
      accessToken,
      isInitializing,
      login,
      register,
      completeGoogleLogin,
      logout,
      refreshSession,
      reloadProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
