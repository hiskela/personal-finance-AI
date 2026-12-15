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
};

@Injectable()
export class FinancialRecordsService {
  constructor(@InjectModel(FinancialRecord.name) private readonly model: Model<FinancialRecordDocument>) {}
  private clean(kind: string, value: Record<string, unknown>) {
    if (!FIELDS[kind]) throw new NotFoundException('Unknown financial resource');
    const out: Record<string, unknown> = {};
    for (const key of FIELDS[kind]) if (value[key] !== undefined) out[key] = value[key];
    for (const key of ['amount', 'openingBalance', 'currentBalance']) if (out[key] !== undefined && (typeof out[key] !== 'number' || !Number.isFinite(out[key]) || (out[key] as number) < 0)) throw new BadRequestException(`${key} must be a non-negative number`);
    return out;
  }
  list(owner: string, kind: string) { return this.model.find({ ownerId: new Types.ObjectId(owner), kind }).sort({ createdAt: -1 }).lean().exec(); }
  async get(owner: string, kind: string, id: string) {
    const result = await this.model.findOne({ _id: id, ownerId: owner, kind }).lean().exec();
    if (!result) throw new NotFoundException('Record not found');
    return result;
  }
  create(owner: string, kind: string, data: Record<string, unknown>) { return this.model.create({ ownerId: new Types.ObjectId(owner), kind, data: this.clean(kind, data) }); }
  async update(owner: string, kind: string, id: string, data: Record<string, unknown>) {
    const result = await this.model.findOneAndUpdate({ _id: id, ownerId: owner, kind }, { $set: { data: this.clean(kind, data) } }, { new: true, runValidators: true }).lean().exec();
    if (!result) throw new NotFoundException('Record not found'); return result;
  }
  async remove(owner: string, kind: string, id: string) {
    const result = await this.model.deleteOne({ _id: id, ownerId: owner, kind }).exec();
    if (!result.deletedCount) throw new NotFoundException('Record not found'); return { deleted: true };
  }
}
