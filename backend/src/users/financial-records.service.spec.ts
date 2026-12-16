import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FinancialRecordsService } from './financial-records.service';

describe('FinancialRecordsService ownership and validation', () => {
  const owner = '507f1f77bcf86cd799439011';
  const model = {
    find: jest.fn(() => ({ sort: jest.fn(() => ({ lean: jest.fn(() => ({ exec: jest.fn().mockResolvedValue([]) })) })) })),
    create: jest.fn(),
    findOneAndUpdate: jest.fn(() => ({ lean: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })) })),
    deleteOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue({ deletedCount: 0 }) })),
    exists: jest.fn().mockResolvedValue(null),
    findOne: jest.fn(),
    updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }) })),
  };
  const service = new FinancialRecordsService(model as never);
  const sourceId = '507f1f77bcf86cd799439012';
  const destinationId = '507f1f77bcf86cd799439013';
  let accounts: Record<string, { data: Record<string, unknown>; save: jest.Mock }>;
  let transactions: Record<string, { _id: string; data: Record<string, unknown>; save: jest.Mock; deleteOne: jest.Mock; toObject: jest.Mock }>;
  beforeEach(() => {
    jest.clearAllMocks();
    accounts = {
      [sourceId]: { data: { currency: 'ETB', openingBalance: 100, currentBalance: 100 }, save: jest.fn().mockResolvedValue(undefined) },
      [destinationId]: { data: { currency: 'ETB', openingBalance: 20, currentBalance: 20 }, save: jest.fn().mockResolvedValue(undefined) },
    };
    transactions = {};
    model.findOne.mockImplementation((query: { _id: string; kind?: string }) => ({ exec: jest.fn().mockResolvedValue(query.kind === 'transaction' ? transactions[String(query._id)] ?? null : accounts[String(query._id)] ?? null) }));
    model.create.mockImplementation(async (input: Array<{ data: Record<string, unknown> }> | { data: Record<string, unknown> }) => {
      if (!Array.isArray(input)) return input;
      return input.map((doc, index) => {
      const id = `txn-${Object.keys(transactions).length + index}`;
      const record: (typeof transactions)[string] = { _id: id, data: doc.data, save: jest.fn().mockResolvedValue(undefined), deleteOne: jest.fn().mockResolvedValue(undefined), toObject: jest.fn() };
      record.toObject.mockImplementation(() => ({ _id: id, data: record.data }));
      transactions[id] = record;
      return record;
      });
    });
  });

  it('filters list queries by owner and kind', async () => {
    await service.list(owner, 'income');
    expect(model.find).toHaveBeenCalledWith({ ownerId: expect.anything(), kind: 'income' });
  });

  it('prevents editing or deleting another user record', async () => {
    await expect(service.update(owner, 'account', '507f1f77bcf86cd799439012', { name: 'x' })).rejects.toThrow(NotFoundException);
    await expect(service.remove(owner, 'account', '507f1f77bcf86cd799439012')).rejects.toThrow(NotFoundException);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ ownerId: owner, kind: 'account' }), expect.anything(), expect.anything());
    expect(model.deleteOne).toHaveBeenCalledWith(expect.objectContaining({ ownerId: owner, kind: 'account' }));
  });

  it('rejects negative financial values', async () => {
    expect(() => service.create(owner, 'savings', { amount: -1 })).toThrow(BadRequestException);
  });

  it('validates budget limits and periods', () => {
    expect(() => service.create(owner, 'budget', { name: 'Food', category: 'Food', limitAmount: 100, currency: 'ETB', period: 'yearly' })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'budget', { name: 'Food', category: 'Food', limitAmount: 100, currency: 'ETB', period: 'monthly' })).not.toThrow();
  });

  it('credits an account for received income', async () => {
    await service.create(owner, 'transaction', { amount: 25.25, currency: 'ETB', type: 'income', accountId: sourceId, date: '2026-12-01' });
    expect(accounts[sourceId].data.currentBalance).toBe(125.25);
  });

  it('accumulates decimal transactions in integer cents', async () => {
    await service.create(owner, 'transaction', { amount: 0.1, currency: 'ETB', type: 'income', accountId: sourceId, date: '2026-12-01' });
    await service.create(owner, 'transaction', { amount: 0.2, currency: 'ETB', type: 'income', accountId: sourceId, date: '2026-12-01' });
    expect(accounts[sourceId].data.currentBalance).toBe(100.3);
  });

  it('debits an account for an expense and rejects overspending', async () => {
    await service.create(owner, 'transaction', { amount: 30, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01' });
    expect(accounts[sourceId].data.currentBalance).toBe(70);
    await expect(service.create(owner, 'transaction', { amount: 100, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01' })).rejects.toThrow(BadRequestException);
  });

  it('moves balances for a transfer without treating it as income or expense', async () => {
    await service.create(owner, 'transaction', { amount: 35, currency: 'ETB', type: 'transfer', accountId: sourceId, destinationAccountId: destinationId, date: '2026-12-01' });
    expect(accounts[sourceId].data.currentBalance).toBe(65);
    expect(accounts[destinationId].data.currentBalance).toBe(55);
  });

  it('rejects transfers across currencies and between the same account', async () => {
    accounts[destinationId].data.currency = 'USD';
    await expect(service.create(owner, 'transaction', { amount: 5, currency: 'ETB', type: 'transfer', accountId: sourceId, destinationAccountId: destinationId, date: '2026-12-01' })).rejects.toThrow(BadRequestException);
    expect(() => service.create(owner, 'transaction', { amount: 5, currency: 'ETB', type: 'transfer', accountId: sourceId, destinationAccountId: sourceId, date: '2026-12-01' })).toThrow(BadRequestException);
  });

  it('reverses old balance effects when editing a transaction', async () => {
    await service.create(owner, 'transaction', { amount: 20, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01' });
    await service.update(owner, 'transaction', 'txn-0', { amount: 40, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-02' });
    expect(accounts[sourceId].data.currentBalance).toBe(60);
    expect(transactions['txn-0'].data.amount).toBe(40);
  });

  it('reverses balance effects when deleting a transaction', async () => {
    await service.create(owner, 'transaction', { amount: 20, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01' });
    await service.remove(owner, 'transaction', 'txn-0');
    expect(accounts[sourceId].data.currentBalance).toBe(100);
    expect(transactions['txn-0'].deleteOne).toHaveBeenCalled();
  });
});
