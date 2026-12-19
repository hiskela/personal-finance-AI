import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'crypto';
import { FinancialRecord, FinancialRecordDocument } from './schemas/financial-record.schema';
import { normalizeMerchant, suggestExpense, type ExpenseSuggestion } from './expense-classifier';
import { calculateBudgetMetrics, getBudgetWindow, isExpenseApplicableToBudget } from './budget-calculations';

const FIELDS: Record<string, string[]> = {
  profile: ['fullName', 'preferredCurrency', 'country', 'employmentType', 'incomeFrequency', 'financialGoals', 'planningPreferences'],
  income: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'],
  account: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'],
  savings: ['location', 'amount', 'currency', 'lastUpdated', 'notes'],
  obligation: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'],
  transaction: ['amount', 'currency', 'type', 'category', 'priority', 'accountId', 'destinationAccountId', 'date', 'description', 'merchant', 'notes', 'source', 'importBatchReference', 'importFingerprint', 'classificationMethod', 'classificationConfidence', 'classificationConfirmed', 'classificationCorrected', 'lineItems'],
  goal: ['name', 'targetAmount', 'currentAmount', 'currency', 'deadline', 'priority', 'description'],
  budget: ['name', 'budgetType', 'category', 'priority', 'limitAmount', 'currency', 'period', 'startDate', 'endDate', 'notificationThresholds', 'active'],
};
const ACCOUNT_TYPES = ['cash', 'bank', 'mobile_money', 'savings', 'other'];
const FREQUENCIES = ['monthly', 'weekly', 'biweekly', 'daily', 'irregular', 'one-time'];
const EMPLOYMENT_TYPES = ['salaried', 'self_employed', 'freelance', 'student', 'business_owner', 'mixed', 'other'];
const CURRENCY_CODE = /^[A-Z]{3}$/;
const cents = (value: unknown) => Math.round(Number(value) * 100);
function validTransactionDate(value: unknown): boolean {
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
  }
  return !Number.isNaN(new Date(text).getTime());
}

@Injectable()
export class FinancialRecordsService {
  constructor(@InjectModel(FinancialRecord.name) private readonly model: Model<FinancialRecordDocument>) {}
  private clean(kind: string, value: Record<string, unknown>) {
    if (!FIELDS[kind]) throw new NotFoundException('Unknown financial resource');
    const out: Record<string, unknown> = {};
    for (const key of FIELDS[kind]) if (value[key] !== undefined) out[key] = value[key];
    for (const key of ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount', 'limitAmount']) if (out[key] !== undefined && (typeof out[key] !== 'number' || !Number.isFinite(out[key]) || (out[key] as number) < 0 || Math.abs((out[key] as number) - cents(out[key]) / 100) > 1e-8)) throw new BadRequestException(`${key} must be a non-negative amount with at most two decimal places`);
    for (const key of ['currency', 'preferredCurrency']) {
      if (out[key] !== undefined) {
        if (typeof out[key] !== 'string') throw new BadRequestException(`${key} must be a 3-letter currency code`);
        const normalized = out[key].trim().toUpperCase();
        if (!CURRENCY_CODE.test(normalized)) throw new BadRequestException(`${key} must be a 3-letter currency code (for example ETB or USD)`);
        out[key] = normalized;
      }
    }
    if (kind === 'profile') {
      if (out.fullName !== undefined && (typeof out.fullName !== 'string' || !out.fullName.trim())) throw new BadRequestException('Full name must be a non-empty string');
      if (out.employmentType !== undefined && !EMPLOYMENT_TYPES.includes(String(out.employmentType))) throw new BadRequestException('Invalid employment or income type');
      if (out.incomeFrequency !== undefined && !FREQUENCIES.includes(String(out.incomeFrequency))) throw new BadRequestException('Invalid income frequency');
    }
    if (kind === 'account') {
      if (out.name !== undefined && (typeof out.name !== 'string' || !out.name.trim())) throw new BadRequestException('Account name must be a non-empty string');
      if (out.type !== undefined && !ACCOUNT_TYPES.includes(String(out.type))) throw new BadRequestException('Invalid account type');
      if (out.active !== undefined && typeof out.active !== 'boolean') throw new BadRequestException('Account active state must be boolean');
    }
    if (kind === 'income' || kind === 'obligation') {
      if (out.name !== undefined && (typeof out.name !== 'string' || !out.name.trim())) throw new BadRequestException('Name must be a non-empty string');
      if (out.frequency !== undefined && !FREQUENCIES.includes(String(out.frequency))) throw new BadRequestException('Invalid frequency');
      if (out.active !== undefined && typeof out.active !== 'boolean') throw new BadRequestException('Active state must be boolean');
    }
    if (kind === 'transaction') {
      if (!Number.isFinite(out.amount as number) || (out.amount as number) <= 0) throw new BadRequestException('Transaction amount must be greater than zero');
      if (!['income', 'expense', 'transfer'].includes(String(out.type))) throw new BadRequestException('Invalid transaction type');
      if (!out.currency || !out.accountId || !out.date) throw new BadRequestException('Currency, account and date are required');
      if (!validTransactionDate(out.date)) throw new BadRequestException('Transaction date is invalid');
      if (out.type === 'transfer' && (!out.destinationAccountId || String(out.accountId) === String(out.destinationAccountId))) throw new BadRequestException('Choose a different destination account for transfers');
      if (out.type !== 'transfer') delete out.destinationAccountId;
      if (out.priority !== undefined && !['need', 'want', 'emergency', 'other'].includes(String(out.priority))) throw new BadRequestException('Invalid spending priority');
      if (out.category !== undefined && (typeof out.category !== 'string' || !out.category.trim())) throw new BadRequestException('Expense category must be a non-empty string');
      if (out.source === undefined) out.source = 'manual';
      if (!['manual', 'csv_import', 'receipt_scan', 'bank_import', 'sms_import'].includes(String(out.source))) throw new BadRequestException('Invalid transaction source');
      if (out.source !== 'csv_import') { delete out.importBatchReference; delete out.importFingerprint; }
      if (out.classificationConfidence !== undefined && (typeof out.classificationConfidence !== 'number' || out.classificationConfidence < 0 || out.classificationConfidence > 1)) throw new BadRequestException('Classification confidence must be between zero and one');
      if (out.classificationConfirmed !== undefined && typeof out.classificationConfirmed !== 'boolean') throw new BadRequestException('Classification confirmation must be boolean');
      if (out.classificationCorrected !== undefined && typeof out.classificationCorrected !== 'boolean') throw new BadRequestException('Classification correction must be boolean');
      if (out.classificationMethod === undefined) out.classificationMethod = out.classificationConfirmed ? 'user_confirmed' : 'rules';
      if (!['rules', 'previous_user_confirmed', 'user_confirmed'].includes(String(out.classificationMethod))) throw new BadRequestException('Invalid classification method');
    }
    if (kind === 'budget') {
      if (!out.name || !out.currency || !['weekly', 'monthly', 'custom'].includes(String(out.period)) || !Number.isFinite(out.limitAmount as number) || (out.limitAmount as number) <= 0 || !out.startDate || !validTransactionDate(out.startDate)) throw new BadRequestException('Budget name, positive limit, currency, valid period and start date are required');
      out.budgetType ??= out.category ? 'category' : 'overall';
      if (!['overall', 'category'].includes(String(out.budgetType))) throw new BadRequestException('Budget type must be overall or category');
      if (out.budgetType === 'category' && (typeof out.category !== 'string' || !out.category.trim())) throw new BadRequestException('Category budgets require a category');
      if (out.budgetType === 'overall') delete out.category;
      if (out.priority !== undefined && !['need', 'want', 'emergency', 'other'].includes(String(out.priority))) throw new BadRequestException('Invalid budget spending priority');
      if (out.endDate !== undefined && (!validTransactionDate(out.endDate) || String(out.endDate).slice(0, 10) < String(out.startDate).slice(0, 10))) throw new BadRequestException('Budget end date must be valid and on or after its start date');
      if (out.period === 'custom' && !out.endDate) throw new BadRequestException('Custom budgets require an end date');
      if (out.notificationThresholds === undefined) out.notificationThresholds = [50, 75, 90, 100];
      if (!Array.isArray(out.notificationThresholds) || !out.notificationThresholds.length || out.notificationThresholds.some(value => typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100)) throw new BadRequestException('Notification thresholds must be whole percentages from 1 to 100');
      out.notificationThresholds = [...new Set(out.notificationThresholds)].sort((a, b) => Number(a) - Number(b));
      if (out.active !== undefined && typeof out.active !== 'boolean') throw new BadRequestException('Budget active state must be boolean');
    }
    return out;
  }
  async suggestExpense(owner: string, description: string, merchant?: string): Promise<ExpenseSuggestion> {
    const baseline = suggestExpense(description, merchant);
    const prior = await this.model.find({ ownerId: new Types.ObjectId(owner), kind: 'transaction', 'data.classificationConfirmed': true }).sort({ updatedAt: -1 }).limit(500).lean().exec();
    const merchantKey = normalizeMerchant(merchant);
    const matches = merchantKey ? prior.filter(record => normalizeMerchant(record.data.merchant) === merchantKey && (record.data.category || record.data.priority)) : [];
    if (matches.length < 2) return baseline;
    const vote = (field: 'category' | 'priority', fallback: string) => {
      const counts = new Map<string, number>();
      for (const record of matches) { const value = record.data[field]; if (typeof value === 'string') counts.set(value, (counts.get(value) ?? 0) + 1); }
      const winner = [...counts].sort((a, b) => b[1] - a[1])[0];
      return winner ? { value: winner[0], agreement: winner[1] / matches.length } : { value: fallback, agreement: 0 };
    };
    const category = vote('category', baseline.category);
    const priority = vote('priority', baseline.priority);
    const confidence = Math.round(Math.min(category.agreement, priority.agreement) * Math.min(0.96, 0.65 + matches.length * 0.1) * 100) / 100;
    return { category: category.value, priority: priority.value, confidence, method: 'previous_user_confirmed', needsConfirmation: confidence < 0.75, explanation: `Based on ${matches.length} previously confirmed expense classifications for this merchant.` };
  }
  async importExpenses(owner: string, rows: Record<string, unknown>[], importBatchReference: string) {
    let imported = 0;
    let skipped = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const batchFingerprints = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const rowNumber = typeof row.importRowNumber === 'number' ? row.importRowNumber : index + 1;
      try {
        const candidate = { ...row, type: 'expense', source: 'csv_import', importBatchReference };
        const clean = this.clean('transaction', candidate);
        const normalized = [String(clean.accountId), String(clean.date).slice(0, 10), String(cents(clean.amount)), String(clean.currency).toUpperCase(), normalizeMerchant(clean.merchant || clean.description)].join('|');
        const fingerprint = createHash('sha256').update(normalized).digest('hex');
        if (batchFingerprints.has(fingerprint) || await this.model.exists({ ownerId: new Types.ObjectId(owner), kind: 'transaction', 'data.importFingerprint': fingerprint })) { skipped++; continue; }
        batchFingerprints.add(fingerprint);
        clean.importFingerprint = fingerprint;
        await this.createTransaction(owner, clean);
        imported++;
      } catch (error) {
        errors.push({ row: rowNumber, message: error instanceof Error ? error.message : 'Invalid expense row' });
      }
    }
    return { imported, skipped, failed: errors.length, errors };
  }
  async budgetOverview(owner: string, asOfInput?: string) {
    const asOf = asOfInput ?? new Date().toISOString().slice(0, 10);
    if (!validTransactionDate(asOf)) throw new BadRequestException('Budget as-of date is invalid');
    const ownerId = new Types.ObjectId(owner);
    const [budgets, transactions] = await Promise.all([
      this.model.find({ ownerId, kind: 'budget' }).sort({ createdAt: -1 }).lean().exec(),
      this.model.find({ ownerId, kind: 'transaction', 'data.type': 'expense' }).sort({ createdAt: -1 }).lean().exec(),
    ]);
    const metrics = budgets.map(budget => {
      const current = calculateBudgetMetrics(budget, transactions, asOf);
      if (!current) return null;
      const history = [];
      const limit = current.period === 'custom' ? 1 : 6;
      for (let periodsBack = limit - 1; periodsBack >= 0; periodsBack--) {
        const previous = calculateBudgetMetrics(budget, transactions, asOf, periodsBack);
        if (previous) history.push({ periodKey: previous.periodKey, startDate: previous.startDate, endDate: previous.endDate, spent: previous.spent, limitAmount: previous.limitAmount, percentageUsed: previous.percentageUsed });
      }
      current.history = history;
      return current;
    }).filter((value): value is NonNullable<typeof value> => value !== null);
    for (const budget of metrics) {
      if (budget.status === 'planned' || budget.status === 'ended' || budget.percentageUsed < Math.min(...budget.thresholds)) continue;
      for (const threshold of budget.thresholds.filter(value => budget.percentageUsed >= value)) {
        const exceeded = budget.percentageUsed > 100 && threshold === 100;
        const alertType = threshold === 100 ? exceeded ? 'exceeded' : 'reached' : `threshold_${threshold}`;
        const query = { ownerId, kind: 'budget_alert', 'data.budgetId': budget.budgetId, 'data.periodKey': budget.periodKey, 'data.threshold': threshold, 'data.alertType': alertType };
        if (await this.model.exists(query)) continue;
        const data = { budgetId: budget.budgetId, budgetName: budget.name, periodKey: budget.periodKey, threshold, alertType, percentageUsed: budget.percentageUsed, currency: budget.currency, status: exceeded ? 'exceeded' : threshold === 100 ? 'reached' : threshold >= 90 ? 'warning' : threshold >= 75 ? 'approaching' : 'progress', message: exceeded ? `${budget.name} is over its spending limit.` : `${budget.name} has reached ${threshold}% of its limit.` };
        try { await this.model.create({ ownerId, kind: 'budget_alert', data }); }
        catch (error) { if ((error as { code?: number })?.code !== 11000) throw error; }
      }
    }
    const active = metrics.filter(metric => metric.status !== 'planned' && metric.status !== 'ended' && budgets.find(budget => String(budget._id) === metric.budgetId)?.data.active !== false);
    const covered = new Map<string, { currency: string; cents: number }>();
    for (const metric of active) {
      const budget = budgets.find(record => String(record._id) === metric.budgetId);
      if (!budget) continue;
      const window = getBudgetWindow(budget.data, asOf);
      if (!window) continue;
      for (const transaction of transactions) {
        if (!isExpenseApplicableToBudget(budget.data, transaction.data, window)) continue;
        const id = String(transaction._id);
        if (!covered.has(id)) covered.set(id, { currency: metric.currency, cents: Math.round(Number(transaction.data.amount) * 100) });
      }
    }
    const currencyTotals = new Map<string, { allocatedCents: number; uniqueSpendCents: number; activeBudgetCount: number }>();
    for (const metric of active) {
      const total = currencyTotals.get(metric.currency) ?? { allocatedCents: 0, uniqueSpendCents: 0, activeBudgetCount: 0 };
      total.allocatedCents += Math.round(metric.limitAmount * 100);
      total.activeBudgetCount++;
      currencyTotals.set(metric.currency, total);
    }
    for (const item of covered.values()) {
      const total = currencyTotals.get(item.currency);
      if (total) total.uniqueSpendCents += item.cents;
    }
    const now = new Date(`${asOf}T00:00:00.000Z`);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const recentCategories = new Map<string, number>();
    const recentMonthRecords = transactions.filter(record => {
      const date = new Date(`${String(record.data.date).slice(0, 10)}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date >= monthStart && date <= now && record.data.classificationConfirmed !== false;
    });
    for (const transaction of recentMonthRecords) {
      const key = `${String(transaction.data.currency)}|${String(transaction.data.category ?? 'Other')}`;
      recentCategories.set(key, (recentCategories.get(key) ?? 0) + Math.round(Number(transaction.data.amount) * 100));
    }
    const categoryChanges = metrics.filter(metric => metric.budgetType === 'category' && metric.history.length >= 2).map(metric => {
      const [previous, current] = metric.history.slice(-2);
      return { budgetId: metric.budgetId, category: metric.category, currency: metric.currency, previousSpent: previous.spent, currentSpent: current.spent, changePercent: previous.spent ? Math.round((current.spent - previous.spent) / previous.spent * 10000) / 100 : null };
    });
    const monthlyHistory = new Map<string, Map<string, number>>();
    for (const record of transactions.filter(item => item.data.classificationConfirmed !== false)) {
      const date = new Date(`${String(record.data.date).slice(0, 10)}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime())) continue;
      const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      const categoryKey = `${String(record.data.currency)}|${String(record.data.category ?? 'Other')}`;
      const values = monthlyHistory.get(categoryKey) ?? new Map<string, number>();
      values.set(month, (values.get(month) ?? 0) + Math.round(Number(record.data.amount) * 100));
      monthlyHistory.set(categoryKey, values);
    }
    const suggestedAmounts = [...monthlyHistory.entries()].filter(([, months]) => months.size >= 3).map(([key, months]) => {
      const [currency, category] = key.split('|');
      const values = [...months.values()];
      const averageCents = Math.round(values.reduce((sum, amount) => sum + amount, 0) / values.length);
      return { currency, category, suggestedMonthlyLimit: averageCents / 100, monthsWithRecordedExpenses: values.length, explanation: `Average spending across ${values.length} months with recorded expenses; this is a descriptive estimate, not a prediction.` };
    });
    const alerts = await this.listBudgetAlerts(owner);
    return {
      asOf,
      transactionPolicy: 'Only expenses count. Income and transfers are excluded. Expenses explicitly marked unconfirmed are excluded; legacy expenses without a confirmation flag count.',
      budgets: metrics,
      totalsByCurrency: [...currencyTotals.entries()].map(([currency, value]) => ({ currency, totalAllocation: value.allocatedCents / 100, uniqueExpensesCovered: value.uniqueSpendCents / 100, activeBudgetCount: value.activeBudgetCount })),
      alerts,
      insights: {
        highestSpendingCategories: [...recentCategories.entries()].map(([key, amount]) => { const [currency, category] = key.split('|'); return { currency, category, spent: amount / 100 }; }).sort((a, b) => b.spent - a.spent).slice(0, 5),
        frequentlyExceededBudgets: metrics.filter(metric => metric.history.filter(item => item.percentageUsed > 100).length >= 2).map(metric => ({ budgetId: metric.budgetId, name: metric.name, exceededPeriods: metric.history.filter(item => item.percentageUsed > 100).length })),
        spendingChanges: categoryChanges,
        belowBudgetCategories: metrics.filter(metric => metric.budgetType === 'category' && ['under_budget', 'progress'].includes(metric.status)).map(metric => ({ budgetId: metric.budgetId, category: metric.category, currency: metric.currency, spent: metric.spent, limitAmount: metric.limitAmount, remaining: metric.remaining })),
        suggestedAmounts,
        insufficientHistory: suggestedAmounts.length === 0,
      },
    };
  }
  async listBudgetAlerts(owner: string) {
    return this.model.find({ ownerId: new Types.ObjectId(owner), kind: 'budget_alert' }).sort({ createdAt: -1 }).limit(50).lean().exec();
  }
  private async account(owner: string, id: string, currency: unknown) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid account');
    const record = await this.model.findOne({ _id: id, ownerId: new Types.ObjectId(owner), kind: 'account' }).exec();
    if (!record || record.data.active === false) throw new BadRequestException('Account not found or inactive');
    if (record.data.currency !== currency) throw new BadRequestException('Transaction and account currencies must match');
    return record;
  }
  private async adjust(owner: string, id: string, amount: number) {
    const record = await this.model.findOne({ _id: id, ownerId: new Types.ObjectId(owner), kind: 'account' }).exec();
    if (!record) throw new BadRequestException('Account not found');
    const currentCents = cents(record.data.currentBalance ?? record.data.openingBalance ?? 0);
    const nextCents = currentCents + cents(amount);
    if (nextCents < 0) throw new BadRequestException('Insufficient account balance');
    record.data.currentBalance = nextCents / 100;
    await record.save();
  }
  private async apply(owner: string, data: Record<string, unknown>, direction: 1 | -1) {
    const amount = Number(data.amount) * direction;
    if (data.type === 'income') await this.adjust(owner, String(data.accountId), amount);
    else if (data.type === 'expense') await this.adjust(owner, String(data.accountId), -amount);
    else {
      await this.adjust(owner, String(data.accountId), -amount);
      try { await this.adjust(owner, String(data.destinationAccountId), amount); }
      catch (error) { await this.adjust(owner, String(data.accountId), amount); throw error; }
    }
  }
  private mapCastError(error: unknown): never {
    if (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'CastError') {
      throw new NotFoundException('Record not found');
    }
    throw error;
  }
  list(owner: string, kind: string) { return this.model.find({ ownerId: new Types.ObjectId(owner), kind }).sort({ createdAt: -1 }).lean().exec(); }
  async get(owner: string, kind: string, id: string) {
    let result: unknown;
    try {
      result = await this.model.findOne({ _id: id, ownerId: owner, kind }).lean().exec();
    } catch (error) {
      this.mapCastError(error);
    }
    if (!result) throw new NotFoundException('Record not found');
    return result;
  }
  create(owner: string, kind: string, data: Record<string, unknown>) {
    const clean = this.clean(kind, kind === 'transaction' ? { ...data, source: 'manual' } : data);
    if (kind === 'transaction') return this.createTransaction(owner, clean);
    return this.model.create({ ownerId: new Types.ObjectId(owner), kind, data: clean });
  }
  private async createTransaction(owner: string, clean: Record<string, unknown>) {
      const source = await this.account(owner, String(clean.accountId), clean.currency);
      if (clean.type === 'transfer') await this.account(owner, String(clean.destinationAccountId), clean.currency);
      if ((clean.type === 'expense' || clean.type === 'transfer') && cents(source.data.currentBalance ?? source.data.openingBalance ?? 0) < cents(clean.amount)) throw new BadRequestException('Insufficient account balance');
      const [created] = await this.model.create([{ ownerId: new Types.ObjectId(owner), kind: 'transaction', data: clean }]);
      try { await this.apply(owner, clean, 1); } catch (error) { await this.model.deleteOne({ _id: created._id }).exec(); throw error; }
      return created;
  }
  async update(owner: string, kind: string, id: string, data: Record<string, unknown>) {
    if (kind === 'account') {
      const history = await this.model.exists({ ownerId: new Types.ObjectId(owner), kind: 'transaction', $or: [{ 'data.accountId': id }, { 'data.destinationAccountId': id }] });
      if (history && (data.openingBalance !== undefined || data.currentBalance !== undefined)) throw new BadRequestException('Account balances cannot be edited while transaction history exists');
    }
    if (kind === 'transaction') {
      const old = await this.model.findOne({ _id: id, ownerId: new Types.ObjectId(owner), kind }).exec();
      if (!old) throw new NotFoundException('Record not found');
      const clean = this.clean(kind, data);
      const previous = { ...old.data };
      clean.source = previous.source ?? 'manual';
      for (const key of ['importBatchReference', 'importFingerprint'] as const) if (previous[key] !== undefined) clean[key] = previous[key];
      await this.account(owner, String(clean.accountId), clean.currency);
      if (clean.type === 'transfer') await this.account(owner, String(clean.destinationAccountId), clean.currency);
      await this.apply(owner, previous, -1);
      try {
        old.data = clean;
        await old.save();
        await this.apply(owner, clean, 1);
        return old.toObject();
      } catch (error) {
        await this.model.updateOne({ _id: id }, { $set: { data: previous } }).exec();
        await this.apply(owner, previous, 1).catch(() => undefined);
        throw error;
      }
    }
    let result: unknown;
    try {
      result = await this.model.findOneAndUpdate({ _id: id, ownerId: owner, kind }, { $set: { data: this.clean(kind, data) } }, { new: true, runValidators: true }).lean().exec();
    } catch (error) {
      this.mapCastError(error);
    }
    if (!result) throw new NotFoundException('Record not found'); return result;
  }
  async remove(owner: string, kind: string, id: string) {
    if (kind === 'account') {
      const history = await this.model.exists({ ownerId: new Types.ObjectId(owner), kind: 'transaction', $or: [{ 'data.accountId': id }, { 'data.destinationAccountId': id }] });
      if (history) throw new BadRequestException('Accounts with transaction history cannot be deleted');
    }
    if (kind === 'transaction') {
      let record: FinancialRecordDocument | null = null;
      try {
        record = await this.model.findOne({ _id: id, ownerId: new Types.ObjectId(owner), kind }).exec();
      } catch (error) {
        this.mapCastError(error);
      }
      if (!record) throw new NotFoundException('Record not found');
      await this.apply(owner, record.data, -1);
      await record.deleteOne();
      return { deleted: true };
    }
    let result: { deletedCount?: number };
    try {
      result = await this.model.deleteOne({ _id: id, ownerId: owner, kind }).exec();
    } catch (error) {
      this.mapCastError(error);
    }
    if (!result.deletedCount) throw new NotFoundException('Record not found'); return { deleted: true };
  }
}
