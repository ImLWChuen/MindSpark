export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  retryable?: boolean;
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

export interface AdminAuditLogEntry {
  id: string;
  userId?: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  resource: string;
  details?: string;
  createdAt: string;
}

export interface AdminAuditLogListResponse {
  logs: AdminAuditLogEntry[];
  total: number;
}
