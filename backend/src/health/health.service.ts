import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

export type DependencyStatus = 'up' | 'down' | 'connecting';

export interface HealthResponse {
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

@Injectable()
export class HealthService {
  constructor(
    @InjectConnection() private readonly mongoConnection: Connection,
    private readonly configService: ConfigService,
  ) {}

  private mapMongoState(readyState: number): DependencyStatus {
    if (readyState === 1) {
      return 'up';
    }
    if (readyState === 2) {
      return 'connecting';
    }
    return 'down';
  }

  getHealth(): HealthResponse {
    const dbStatus = this.mapMongoState(this.mongoConnection.readyState);

    return {
      status: dbStatus === 'up' ? 'ok' : 'degraded',
      service: 'pace-ai-backend',
      version: '0.1.0',
      environment: this.configService.get<string>('nodeEnv', 'development'),
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      dependencies: {
        database: {
          status: dbStatus,
          engine: 'mongodb',
        },
      },
    };
  }

  async getSystemHealth(): Promise<HealthResponse> {
    const baseHealth = this.getHealth();
    const aiUrl = this.configService.get<string>(
      'aiServiceUrl',
      'http://127.0.0.1:8000',
    );
    const start = Date.now();

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const response = await fetch(`${aiUrl}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const aiStatus: DependencyStatus = response.ok ? 'up' : 'down';
      return {
        ...baseHealth,
        status:
          baseHealth.dependencies.database.status === 'up' && aiStatus === 'up'
            ? 'ok'
            : 'degraded',
        dependencies: {
          ...baseHealth.dependencies,
          aiService: {
            status: aiStatus,
            url: aiUrl,
            latencyMs: Date.now() - start,
          },
        },
      };
    } catch (error) {
      return {
        ...baseHealth,
        status: 'degraded',
        dependencies: {
          ...baseHealth.dependencies,
          aiService: {
            status: 'down',
            url: aiUrl,
            latencyMs: Date.now() - start,
            error: error instanceof Error ? error.message : 'Unreachable',
          },
        },
      };
    }
  }
}
