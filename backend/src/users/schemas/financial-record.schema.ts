import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FinancialRecordDocument = HydratedDocument<FinancialRecord>;

@Schema({ timestamps: true, collection: 'financial_records', strict: true })
export class FinancialRecord {
  @Prop({ type: Types.ObjectId, required: true, index: true }) ownerId!: Types.ObjectId;
  @Prop({ required: true, enum: ['profile', 'income', 'account', 'savings', 'obligation', 'transaction', 'goal', 'budget'], index: true }) kind!: string;
  @Prop({ type: Object, required: true }) data!: Record<string, unknown>;
}

export const FinancialRecordSchema = SchemaFactory.createForClass(FinancialRecord);
FinancialRecordSchema.index({ ownerId: 1, kind: 1, createdAt: -1 });
FinancialRecordSchema.index({ ownerId: 1, 'data.importFingerprint': 1 }, { unique: true, partialFilterExpression: { 'data.importFingerprint': { $exists: true } } });
