import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ScreenType = "light" | "dark" | "system";
export type ResolvedScreenTheme = "light" | "dark";

export const SCREEN_TYPE_STORAGE_KEY = "cloudvault_screen_type";

export interface ThemeContextValue {
  screenType: ScreenType;
  resolvedTheme: ResolvedScreenTheme;
  setScreenType: (next: ScreenType) => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function isValidScreenType(value: unknown): value is ScreenType {
  return value === "light" || value === "dark" || value === "system";
}

function readStoredScreenType(): ScreenType {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(SCREEN_TYPE_STORAGE_KEY);
    return isValidScreenType(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyThemeToDocument(resolved: ResolvedScreenTheme) {
  if (typeof document === "undefined") return;
  const isDark = resolved === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.dataset.theme = resolved;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", isDark ? "#090E1A" : "#F8FAFC");
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [screenType, setScreenTypeState] = useState<ScreenType>(() => readStoredScreenType());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => getSystemPrefersDark());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const updateMatch = (matches: boolean) => setSystemPrefersDark(matches);
    updateMatch(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      updateMatch(event.matches);
    };

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    }

    // Fallback for older mobile Safari browsers
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const resolvedTheme: ResolvedScreenTheme =
    screenType === "system" ? (systemPrefersDark ? "dark" : "light") : screenType;

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  const setScreenType = useCallback((next: ScreenType) => {
    setScreenTypeState(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SCREEN_TYPE_STORAGE_KEY, next);
      } catch {
        // Ignore storage quota / private mode errors cleanly
      }
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      screenType,
      resolvedTheme,
      setScreenType,
    }),
    [screenType, resolvedTheme, setScreenType],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
