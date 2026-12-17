import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsObject, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CsrfGuard } from '../auth/guards/csrf.guard';
import { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { FinancialRecordsService } from './financial-records.service';

class RecordDto { @IsObject() data!: Record<string, unknown>; }
class ExpenseClassifyDto { @IsString() description!: string; @IsOptional() @IsString() merchant?: string; }
class ExpenseImportDto { @IsString() importBatchReference!: string; @IsArray() @ArrayMaxSize(500) @IsObject({ each: true }) rows!: Record<string, unknown>[]; }
class BudgetOverviewQueryDto { @IsOptional() @IsString() asOf?: string; }

@ApiTags('Financial records')
@ApiCookieAuth('pace_ai_access_token')
@UseGuards(JwtAuthGuard)
@Controller('financial')
export class FinancialRecordsController {
  constructor(private readonly records: FinancialRecordsService) {}
  @Get('budgets/overview') budgetOverview(@CurrentUser() user: AuthenticatedUser, @Query() query: BudgetOverviewQueryDto) { return this.records.budgetOverview(user.id, query.asOf); }
  @Get('budgets/alerts') budgetAlerts(@CurrentUser() user: AuthenticatedUser) { return this.records.listBudgetAlerts(user.id); }
  @Get(':kind') list(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string) { return this.records.list(user.id, kind); }
  @Get(':kind/:id') get(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string) { return this.records.get(user.id, kind, id); }
  @UseGuards(CsrfGuard)
  @Post('transactions/classify') classify(@CurrentUser() user: AuthenticatedUser, @Body() dto: ExpenseClassifyDto) { return this.records.suggestExpense(user.id, dto.description, dto.merchant); }
  @UseGuards(CsrfGuard)
  @Post('transactions/import') importExpenses(@CurrentUser() user: AuthenticatedUser, @Body() dto: ExpenseImportDto) { return this.records.importExpenses(user.id, dto.rows, dto.importBatchReference); }
  @UseGuards(CsrfGuard)
  @Post(':kind') create(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Body() dto: RecordDto) { return this.records.create(user.id, kind, dto.data); }
  @UseGuards(CsrfGuard)
  @Patch(':kind/:id') update(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string, @Body() dto: RecordDto) { return this.records.update(user.id, kind, id, dto.data); }
  @UseGuards(CsrfGuard)
  @Delete(':kind/:id') remove(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Param('id') id: string) { return this.records.remove(user.id, kind, id); }
}
