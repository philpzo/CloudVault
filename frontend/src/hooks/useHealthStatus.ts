import { useCallback, useEffect, useState } from "react";
import { fetchBackendHealth } from "@/services/healthService";
import type { HealthConnectionState, HealthResponse } from "@/types/api";

interface UseHealthStatusResult {
  state: HealthConnectionState;
  data: HealthResponse | null;
  lastCheckedAt: Date | null;
  refresh: () => Promise<void>;
}

export function useHealthStatus(): UseHealthStatusResult {
  const [state, setState] = useState<HealthConnectionState>("checking");
  const [data, setData] = useState<HealthResponse | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  const checkHealth = useCallback(async (signal?: AbortSignal) => {
    setState("checking");
    try {
      const response = await fetchBackendHealth(signal);
      if (signal?.aborted) return;
      setData(response);
      setState(response.status === "healthy" ? "online" : "offline");
      setLastCheckedAt(new Date());
    } catch {
      if (signal?.aborted) return;
      setData(null);
      setState("offline");
      setLastCheckedAt(new Date());
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal);
    return () => controller.abort();
  }, [checkHealth]);

  return {
    state,
    data,
    lastCheckedAt,
    refresh: () => checkHealth(),
  };
}
