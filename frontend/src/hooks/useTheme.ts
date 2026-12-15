import { useContext } from "react";
import { ThemeContext, type ThemeContextValue } from "@/context/ThemeContext";

const FALLBACK_THEME_CONTEXT: ThemeContextValue = {
  screenType: "system",
  resolvedTheme: "light",
  setScreenType: () => undefined,
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  return ctx ?? FALLBACK_THEME_CONTEXT;
}
