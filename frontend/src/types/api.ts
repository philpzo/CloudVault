export interface HealthResponse {
  status: string;
  application: string;
}

export type HealthConnectionState = "checking" | "online" | "offline";

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    request_id?: string;
  };
}
