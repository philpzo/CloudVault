import { useCallback, useState } from "react";

export function useSidebar() {
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const openMobile = useCallback(() => setIsMobileOpen(true), []);
  const closeMobile = useCallback(() => setIsMobileOpen(false), []);
  const toggleMobile = useCallback(() => setIsMobileOpen((prev) => !prev), []);

  return {
    isMobileOpen,
    openMobile,
    closeMobile,
    toggleMobile,
  };
}
