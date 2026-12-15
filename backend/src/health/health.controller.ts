import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HealthResponse, HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Backend service and MongoDB health check' })
  @ApiResponse({ status: 200, description: 'Service health status' })
  getHealth(): HealthResponse {
    return this.healthService.getHealth();
  }

  @Get('system')
  @ApiOperation({
    summary: 'Aggregated health check including database and Python AI service',
  })
  @ApiResponse({ status: 200, description: 'System-wide health status' })
  getSystemHealth(): Promise<HealthResponse> {
    return this.healthService.getSystemHealth();
  }
}
