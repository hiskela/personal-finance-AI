export type DependencyStatus = 'up' | 'down' | 'connecting';

export interface BackendSystemHealth {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  dependencies: {
    database: {
      status: DependencyStatus;
      engine: string;
    };
    aiService?: {
      status: DependencyStatus;
      url: string;
      latencyMs?: number;
      error?: string;
    };
  };
}

export interface AiServiceHealth {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  ml_libraries: {
    numpy: string;
    pandas: string;
    scikit_learn: string;
    river: string;
  };
  capabilities: {
    behaviour_learning: string;
    goal_forecasting: string;
    adaptive_recommendations: string;
    purchase_simulator: string;
  };
}
