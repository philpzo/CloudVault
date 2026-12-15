import { useCallback, useEffect, useState } from "react";
import { fetchBackendHealth, fetchDatabaseHealth } from "@/services/healthService";
import type {
  DatabaseHealthResponse,
  HealthConnectionState,
  HealthResponse,
} from "@/types/api";

interface UseHealthStatusResult {
  state: HealthConnectionState;
  data: HealthResponse | null;
  dbHealth: DatabaseHealthResponse | null;
  lastCheckedAt: Date | null;
  refresh: () => Promise<void>;
}

export function useHealthStatus(): UseHealthStatusResult {
  const [state, setState] = useState<HealthConnectionState>("checking");
  const [data, setData] = useState<HealthResponse | null>(null);
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  const checkHealth = useCallback(async (signal?: AbortSignal) => {
    setState("checking");
    try {
      const [apiRes, dbRes] = await Promise.allSettled([
        fetchBackendHealth(signal),
        fetchDatabaseHealth(signal),
      ]);
      if (signal?.aborted) return;

      if (apiRes.status === "fulfilled") {
        setData(apiRes.value);
        setState(apiRes.value.status === "healthy" ? "online" : "offline");
      } else {
        setData(null);
        setState("offline");
      }

      if (dbRes.status === "fulfilled") {
        setDbHealth(dbRes.value);
      } else {
        setDbHealth(null);
      }
      setLastCheckedAt(new Date());
    } catch {
      if (signal?.aborted) return;
      setData(null);
      setDbHealth(null);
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
    dbHealth,
    lastCheckedAt,
    refresh: () => checkHealth(),
  };
}
