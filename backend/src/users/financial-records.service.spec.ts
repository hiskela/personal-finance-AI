import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FinancialRecordsService } from './financial-records.service';

describe('FinancialRecordsService ownership and validation', () => {
  const owner = '507f1f77bcf86cd799439011';
  const model = {
    find: jest.fn(() => { const query: Record<string, jest.Mock> = { sort: jest.fn(), limit: jest.fn(), lean: jest.fn(), exec: jest.fn() }; query.sort.mockReturnValue(query); query.limit.mockReturnValue(query); query.lean.mockReturnValue(query); query.exec.mockResolvedValue([]); return query; }),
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
  let confirmedRecords: Array<{ data: Record<string, unknown> }>;
  beforeEach(() => {
    jest.clearAllMocks();
    accounts = {
      [sourceId]: { data: { currency: 'ETB', openingBalance: 100, currentBalance: 100 }, save: jest.fn().mockResolvedValue(undefined) },
      [destinationId]: { data: { currency: 'ETB', openingBalance: 20, currentBalance: 20 }, save: jest.fn().mockResolvedValue(undefined) },
    };
    transactions = {};
    confirmedRecords = [];
    model.find.mockImplementation(() => { const query: Record<string, jest.Mock> = { sort: jest.fn(), limit: jest.fn(), lean: jest.fn(), exec: jest.fn() }; query.sort.mockReturnValue(query); query.limit.mockReturnValue(query); query.lean.mockReturnValue(query); query.exec.mockResolvedValue(confirmedRecords); return query; });
    model.exists.mockImplementation(async (query: Record<string, unknown>) => {
      const fingerprint = query['data.importFingerprint'];
      if (typeof fingerprint === 'string') return Object.values(transactions).some(record => record.data.importFingerprint === fingerprint) ? { _id: 'existing' } : null;
      return null;
    });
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

  it('validates expense priority and classification metadata', () => {
    const base = { amount: 1, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01' };
    expect(() => service.create(owner, 'transaction', { ...base, priority: 'essential' })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'transaction', { ...base, classificationConfidence: 1.5 })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'transaction', { ...base, classificationMethod: 'made_up_ai' })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'transaction', { ...base, date: '2026-02-31' })).toThrow(BadRequestException);
  });

  it('validates budget limits and periods', () => {
    const startDate = '2026-12-01';
    expect(() => service.create(owner, 'budget', { name: 'Food', budgetType: 'category', category: 'Food', limitAmount: 100, currency: 'ETB', period: 'yearly', startDate })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'budget', { name: 'Food', budgetType: 'category', category: 'Food', limitAmount: 100, currency: 'ETB', period: 'monthly', startDate })).not.toThrow();
    expect(() => service.create(owner, 'budget', { name: 'Trip', budgetType: 'overall', limitAmount: 0, currency: 'USD', period: 'custom', startDate, endDate: '2026-12-31' })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'budget', { name: 'Trip', budgetType: 'overall', limitAmount: 100, currency: 'USD', period: 'custom', startDate, endDate: '2026-11-30' })).toThrow(BadRequestException);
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

  it('imports expenses and skips repeated rows and repeated uploads', async () => {
    const row = { amount: 10, currency: 'ETB', accountId: sourceId, date: '2026-12-01', description: 'Corner shop', merchant: 'Corner Shop', category: 'Shopping' };
    const first = await service.importExpenses(owner, [row, row], 'batch-a');
    expect(first).toMatchObject({ imported: 1, skipped: 1, failed: 0 });
    const replay = await service.importExpenses(owner, [row], 'batch-b');
    expect(replay).toMatchObject({ imported: 0, skipped: 1, failed: 0 });
    expect(accounts[sourceId].data.currentBalance).toBe(90);
  });

  it('learns expense classification from confirmed history for the authenticated owner', async () => {
    confirmedRecords = [1, 2].map(() => ({ data: { merchant: 'Fresh Market', category: 'Food and groceries', priority: 'need' } }));
    const result = await service.suggestExpense(owner, 'weekly shop', 'Fresh Market');
    expect(result).toMatchObject({ category: 'Food and groceries', priority: 'need', method: 'previous_user_confirmed', needsConfirmation: false });
    expect(model.find).toHaveBeenCalledWith({ ownerId: expect.anything(), kind: 'transaction', 'data.classificationConfirmed': true });
  });

  it('returns invalid imported rows as errors without changing balances', async () => {
    const results = await service.importExpenses(owner, [
      { amount: -4, currency: 'ETB', accountId: sourceId, date: '2026-12-01', description: 'Invalid amount' },
      { amount: 4, currency: 'USD', accountId: sourceId, date: '2026-12-01', description: 'Wrong currency' },
    ], 'batch-invalid');
    expect(results).toMatchObject({ imported: 0, skipped: 0, failed: 2 });
    expect(accounts[sourceId].data.currentBalance).toBe(100);
  });

  it('persists custom category, priority, and user-confirmed classification separately', async () => {
    await service.create(owner, 'transaction', { amount: 3, currency: 'ETB', type: 'expense', accountId: sourceId, date: '2026-12-01', category: 'My custom category', priority: 'want', classificationConfirmed: true, classificationCorrected: true, classificationMethod: 'user_confirmed' });
    expect(transactions['txn-0'].data).toMatchObject({ category: 'My custom category', priority: 'want', classificationConfirmed: true, classificationCorrected: true, classificationMethod: 'user_confirmed', source: 'manual' });
  });

  it('validates account types, strips banking credentials, and allows supported accounts', async () => {
    expect(() => service.create(owner, 'account', { name: 'Wallet', type: 'expense', currency: 'ETB', openingBalance: 0 })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'account', { name: 'Wallet', type: 'cash', currency: 'ET', openingBalance: 0 })).toThrow(BadRequestException);
    await service.create(owner, 'account', { name: 'Telebirr', type: 'mobile_money', currency: 'etb', openingBalance: 250, pin: '1234', password: 'secret' } as Record<string, unknown>);
    expect(model.create).toHaveBeenCalledWith({
      ownerId: expect.anything(),
      kind: 'account',
      data: { name: 'Telebirr', type: 'mobile_money', currency: 'ETB', openingBalance: 250 },
    });
  });

  it('validates profile and income frequency fields and normalizes preferredCurrency', async () => {
    expect(() => service.create(owner, 'income', { name: 'Salary', amount: 5000, currency: 'ETB', frequency: 'quarterly' })).toThrow(BadRequestException);
    expect(() => service.create(owner, 'profile', { fullName: 'Abebe', employmentType: 'invalid_type', preferredCurrency: 'ETB' })).toThrow(BadRequestException);
    await service.create(owner, 'profile', { fullName: 'Abebe', country: 'Ethiopia', preferredCurrency: 'etb', employmentType: 'freelance', incomeFrequency: 'irregular', financialGoals: 'Emergency fund' });
    expect(model.create).toHaveBeenCalledWith({
      ownerId: expect.anything(),
      kind: 'profile',
      data: { fullName: 'Abebe', country: 'Ethiopia', preferredCurrency: 'ETB', employmentType: 'freelance', incomeFrequency: 'irregular', financialGoals: 'Emergency fund' },
    });
  });

  it('maps Mongoose CastError to NotFoundException on get', async () => {
    model.findOne.mockReturnValueOnce({ lean: () => ({ exec: jest.fn().mockRejectedValue({ name: 'CastError' }) }) });
    await expect(service.get(owner, 'account', 'not-an-object-id')).rejects.toThrow(NotFoundException);
  });
});
