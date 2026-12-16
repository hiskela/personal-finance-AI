import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'crypto';
import { FinancialRecord, FinancialRecordDocument } from './schemas/financial-record.schema';
import { normalizeMerchant, suggestExpense, type ExpenseSuggestion } from './expense-classifier';

const FIELDS: Record<string, string[]> = {
  profile: ['fullName', 'preferredCurrency', 'country', 'planningPreferences'],
  income: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'],
  account: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'],
  savings: ['location', 'amount', 'currency', 'lastUpdated', 'notes'],
  obligation: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'],
  transaction: ['amount', 'currency', 'type', 'category', 'priority', 'accountId', 'destinationAccountId', 'date', 'description', 'merchant', 'notes', 'source', 'importBatchReference', 'importFingerprint', 'classificationMethod', 'classificationConfidence', 'classificationConfirmed', 'classificationCorrected', 'lineItems'],
  goal: ['name', 'targetAmount', 'currentAmount', 'currency', 'deadline', 'priority', 'description'],
  budget: ['name', 'category', 'limitAmount', 'currency', 'period', 'startDate', 'active'],
};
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
    if (kind === 'budget' && (!out.name || !out.category || !out.currency || !['weekly', 'monthly'].includes(String(out.period)) || !Number.isFinite(out.limitAmount as number) || (out.limitAmount as number) <= 0)) throw new BadRequestException('Budget name, category, positive limit, currency and weekly or monthly period are required');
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
  list(owner: string, kind: string) { return this.model.find({ ownerId: new Types.ObjectId(owner), kind }).sort({ createdAt: -1 }).lean().exec(); }
  async get(owner: string, kind: string, id: string) {
    const result = await this.model.findOne({ _id: id, ownerId: owner, kind }).lean().exec();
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
    const result = await this.model.findOneAndUpdate({ _id: id, ownerId: owner, kind }, { $set: { data: this.clean(kind, data) } }, { new: true, runValidators: true }).lean().exec();
    if (!result) throw new NotFoundException('Record not found'); return result;
  }
  async remove(owner: string, kind: string, id: string) {
    if (kind === 'account') {
      const history = await this.model.exists({ ownerId: new Types.ObjectId(owner), kind: 'transaction', $or: [{ 'data.accountId': id }, { 'data.destinationAccountId': id }] });
      if (history) throw new BadRequestException('Accounts with transaction history cannot be deleted');
    }
    if (kind === 'transaction') {
      const record = await this.model.findOne({ _id: id, ownerId: new Types.ObjectId(owner), kind }).exec();
      if (!record) throw new NotFoundException('Record not found');
      await this.apply(owner, record.data, -1);
      await record.deleteOne();
      return { deleted: true };
    }
    const result = await this.model.deleteOne({ _id: id, ownerId: owner, kind }).exec();
    if (!result.deletedCount) throw new NotFoundException('Record not found'); return { deleted: true };
  }
}
