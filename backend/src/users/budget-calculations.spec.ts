import { calculateBudgetMetrics, getBudgetWindow } from './budget-calculations';

const expense = (data: Record<string, unknown>) => ({ data: { type: 'expense', classificationConfirmed: true, currency: 'ETB', category: 'Food', priority: 'need', amount: 10, date: '2026-12-10', ...data } });

describe('budget period and spending calculations', () => {
  it('builds anchored weekly and monthly windows and fixed custom windows', () => {
    expect(getBudgetWindow({ startDate: '2026-12-14', period: 'weekly' }, '2026-12-17')).toMatchObject({ startDate: '2026-12-14', endDate: '2026-12-20' });
    expect(getBudgetWindow({ startDate: '2026-11-30', period: 'monthly' }, '2026-12-17')).toMatchObject({ startDate: '2026-11-30', endDate: '2026-12-29' });
    expect(getBudgetWindow({ startDate: '2026-12-01', endDate: '2026-12-20', period: 'custom' }, '2026-12-17')).toMatchObject({ startDate: '2026-12-01', endDate: '2026-12-20' });
  });

  it('counts confirmed matching expenses only and keeps currencies independent', () => {
    const budget = { _id: 'b1', data: { name: 'Food needs', budgetType: 'category', category: 'Food', priority: 'need', period: 'monthly', startDate: '2026-12-01', limitAmount: 100, currency: 'ETB' } };
    const metrics = calculateBudgetMetrics(budget, [
      expense({ amount: 50, date: '2026-12-04' }),
      expense({ amount: 20, date: '2026-12-08', priority: 'want' }),
      expense({ amount: 99, currency: 'USD' }),
      expense({ amount: 40, classificationConfirmed: false }),
      expense({ amount: 500, type: 'income' }),
      expense({ amount: 500, type: 'transfer' }),
      expense({ amount: 80, date: '2026-11-30' }),
    ], '2026-12-17');
    expect(metrics).toMatchObject({ spent: 50, remaining: 50, percentageUsed: 50, transactionCount: 1, averageTransaction: 50, status: 'progress' });
  });

  it('calculates overages in cents without counting an expense twice within one budget', () => {
    const budget = { _id: 'b2', data: { budgetType: 'overall', period: 'custom', startDate: '2026-12-01', endDate: '2026-12-31', limitAmount: 100, currency: 'ETB' } };
    const metrics = calculateBudgetMetrics(budget, [expense({ amount: 100.1 }), expense({ amount: 0.2 })], '2026-12-17');
    expect(metrics).toMatchObject({ spent: 100.3, remaining: -0.3, status: 'exceeded', transactionCount: 2, percentageUsed: 100.3 });
  });
});
