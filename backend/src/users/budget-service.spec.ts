import { FinancialRecordsService } from './financial-records.service';

type TestRecord = { _id: string; data: Record<string, unknown> };

describe('budget overview and alert persistence', () => {
  const owner = '507f1f77bcf86cd799439011';
  let budgets: TestRecord[];
  let transactions: TestRecord[];
  let alerts: Array<Record<string, unknown>>;
  const model = {
    find: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
  };
  const service = new FinancialRecordsService(model as never);

  beforeEach(() => {
    jest.clearAllMocks();
    budgets = [
      { _id: 'overall', data: { name: 'All spending', budgetType: 'overall', period: 'monthly', startDate: '2026-12-01', limitAmount: 100, currency: 'ETB', active: true } },
      { _id: 'food', data: { name: 'Food', budgetType: 'category', category: 'Food', priority: 'need', period: 'monthly', startDate: '2026-12-01', limitAmount: 80, currency: 'ETB', active: true } },
    ];
    transactions = [
      { _id: 'expense1', data: { type: 'expense', amount: 50, currency: 'ETB', category: 'Food', priority: 'need', date: '2026-12-10', classificationConfirmed: true } },
      { _id: 'expense2', data: { type: 'expense', amount: 15, currency: 'USD', category: 'Food', date: '2026-12-11' } },
      { _id: 'income', data: { type: 'income', amount: 5000, currency: 'ETB', date: '2026-12-12' } },
      { _id: 'unconfirmed', data: { type: 'expense', amount: 30, currency: 'ETB', category: 'Food', date: '2026-12-12', classificationConfirmed: false } },
    ];
    alerts = [];
    model.find.mockImplementation((filter: { kind: string }) => {
      const records = filter.kind === 'budget' ? budgets : filter.kind === 'budget_alert' ? alerts : transactions;
      const query: Record<string, jest.Mock> = { sort: jest.fn(), limit: jest.fn(), lean: jest.fn(), exec: jest.fn() };
      query.sort.mockReturnValue(query); query.limit.mockReturnValue(query); query.lean.mockReturnValue(query); query.exec.mockResolvedValue(records);
      return query;
    });
    model.exists.mockImplementation(async (filter: Record<string, unknown>) => alerts.some(alert => {
      const data = alert.data as Record<string, unknown>;
      return data.budgetId === filter['data.budgetId'] && data.periodKey === filter['data.periodKey'] && data.threshold === filter['data.threshold'] && data.alertType === filter['data.alertType'];
    }));
    model.create.mockImplementation(async (record: Record<string, unknown>) => { alerts.push(record); return record; });
  });

  it('calculates each matching budget independently and does not double count portfolio spending', async () => {
    const result = await service.budgetOverview(owner, '2026-12-17');
    expect(result.budgets.map((budget: { budgetId: string; spent: number }) => [budget.budgetId, budget.spent])).toEqual([['overall', 50], ['food', 50]]);
    expect(result.totalsByCurrency).toEqual([{ currency: 'ETB', totalAllocation: 180, uniqueExpensesCovered: 50, activeBudgetCount: 2 }]);
    expect(result.budgets[0].transactionCount).toBe(1);
    expect(result.transactionPolicy).toContain('explicitly marked unconfirmed are excluded');
    expect(model.find).toHaveBeenCalledWith(expect.objectContaining({ ownerId: expect.anything(), kind: 'budget' }));
  });

  it('creates threshold alerts once, distinguishes reached from exceeded, and recalculates decreases', async () => {
    budgets = [budgets[0]];
    transactions = [{ _id: 'expense1', data: { type: 'expense', amount: 100, currency: 'ETB', date: '2026-12-10' } }];
    const reached = await service.budgetOverview(owner, '2026-12-17');
    await service.budgetOverview(owner, '2026-12-17');
    expect(alerts).toHaveLength(4);
    expect(reached.budgets[0].status).toBe('reached');
    transactions[0].data.amount = 120;
    const exceeded = await service.budgetOverview(owner, '2026-12-17');
    expect(exceeded.budgets[0].status).toBe('exceeded');
    expect(alerts.filter(alert => (alert.data as Record<string, unknown>).alertType === 'exceeded')).toHaveLength(1);
    transactions[0].data.amount = 20;
    const reduced = await service.budgetOverview(owner, '2026-12-17');
    expect(reduced.budgets[0]).toMatchObject({ spent: 20, remaining: 80, status: 'under_budget' });
  });
});
