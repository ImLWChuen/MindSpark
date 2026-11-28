export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: {
    requestId?: string;
    timestamp: string;
  };
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  database: 'connected' | 'disconnected';
  timestamp: string;
}
