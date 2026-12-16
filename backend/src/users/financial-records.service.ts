import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FinancialRecord, FinancialRecordDocument } from './schemas/financial-record.schema';

const FIELDS: Record<string, string[]> = {
  profile: ['fullName', 'preferredCurrency', 'country', 'planningPreferences'],
  income: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'],
  account: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'],
  savings: ['location', 'amount', 'currency', 'lastUpdated', 'notes'],
  obligation: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'],
  transaction: ['amount', 'currency', 'type', 'category', 'accountId', 'destinationAccountId', 'date', 'description', 'notes'],
  goal: ['name', 'targetAmount', 'currentAmount', 'currency', 'deadline', 'priority', 'description'],
  budget: ['name', 'category', 'limitAmount', 'currency', 'period', 'startDate', 'active'],
};

@Injectable()
export class FinancialRecordsService {
  constructor(@InjectModel(FinancialRecord.name) private readonly model: Model<FinancialRecordDocument>) {}
  private clean(kind: string, value: Record<string, unknown>) {
    if (!FIELDS[kind]) throw new NotFoundException('Unknown financial resource');
    const out: Record<string, unknown> = {};
    for (const key of FIELDS[kind]) if (value[key] !== undefined) out[key] = value[key];
    for (const key of ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount', 'limitAmount']) if (out[key] !== undefined && (typeof out[key] !== 'number' || !Number.isFinite(out[key]) || (out[key] as number) < 0 || Math.round((out[key] as number) * 100) !== (out[key] as number) * 100)) throw new BadRequestException(`${key} must be a non-negative amount with at most two decimal places`);
    if (kind === 'transaction') {
      if (!Number.isFinite(out.amount as number) || (out.amount as number) <= 0) throw new BadRequestException('Transaction amount must be greater than zero');
      if (!['income', 'expense', 'transfer'].includes(String(out.type))) throw new BadRequestException('Invalid transaction type');
      if (!out.currency || !out.accountId || !out.date) throw new BadRequestException('Currency, account and date are required');
      if (out.type === 'transfer' && (!out.destinationAccountId || String(out.accountId) === String(out.destinationAccountId))) throw new BadRequestException('Choose a different destination account for transfers');
      if (out.type !== 'transfer') delete out.destinationAccountId;
    }
    if (kind === 'budget' && (!out.name || !out.category || !out.currency || !['weekly', 'monthly'].includes(String(out.period)) || !Number.isFinite(out.limitAmount as number) || (out.limitAmount as number) <= 0)) throw new BadRequestException('Budget name, category, positive limit, currency and weekly or monthly period are required');
    return out;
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
    const current = Number(record.data.currentBalance ?? record.data.openingBalance ?? 0);
    const next = Math.round((current + amount) * 100) / 100;
    if (next < 0) throw new BadRequestException('Insufficient account balance');
    record.data.currentBalance = next;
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
    const clean = this.clean(kind, data);
    if (kind === 'transaction') return this.createTransaction(owner, clean);
    return this.model.create({ ownerId: new Types.ObjectId(owner), kind, data: clean });
  }
  private async createTransaction(owner: string, clean: Record<string, unknown>) {
      const source = await this.account(owner, String(clean.accountId), clean.currency);
      if (clean.type === 'transfer') await this.account(owner, String(clean.destinationAccountId), clean.currency);
      if (clean.type === 'expense' && Number(source.data.currentBalance ?? source.data.openingBalance ?? 0) < Number(clean.amount)) throw new BadRequestException('Insufficient account balance');
      if (clean.type === 'transfer' && Number(source.data.currentBalance ?? source.data.openingBalance ?? 0) < Number(clean.amount)) throw new BadRequestException('Insufficient account balance');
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
