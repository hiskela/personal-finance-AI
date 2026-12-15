import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CsrfGuard } from '../auth/guards/csrf.guard';
import { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { FinancialRecordsService } from './financial-records.service';

class RecordDto { @IsObject() data!: Record<string, unknown>; }

@ApiTags('Financial records')
@ApiCookieAuth('pace_ai_access_token')
@UseGuards(JwtAuthGuard)
@Controller('financial')
export class FinancialRecordsController {
  constructor(private readonly records: FinancialRecordsService) {}
  @Get(':kind') list(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string) { return this.records.list(user.id, kind); }
  @Get(':kind/:id') get(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string) { return this.records.get(user.id, kind, id); }
  @UseGuards(CsrfGuard)
  @Post(':kind') create(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Body() dto: RecordDto) { return this.records.create(user.id, kind, dto.data); }
  @UseGuards(CsrfGuard)
  @Patch(':kind/:id') update(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string, @Body() dto: RecordDto) { return this.records.update(user.id, kind, id, dto.data); }
  @UseGuards(CsrfGuard)
  @Delete(':kind/:id') remove(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string) { return this.records.remove(user.id, kind, id); }
}
