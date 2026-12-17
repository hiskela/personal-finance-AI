export type BudgetStatus = 'planned' | 'under_budget' | 'progress' | 'approaching' | 'warning' | 'reached' | 'exceeded' | 'ended';
export interface BudgetRecordLike { _id?: unknown; data: Record<string, unknown> }
export interface ExpenseRecordLike { data: Record<string, unknown> }

export interface BudgetWindow { startDate: string; endDate: string; periodKey: string; status: 'active' | 'planned' | 'ended' }
export interface BudgetHistoryPoint { periodKey: string; startDate: string; endDate: string; spent: number; limitAmount: number; percentageUsed: number }
export interface BudgetMetrics extends Omit<BudgetWindow, 'status'> {
  budgetId: string;
  settings: Record<string, unknown>;
  name: string;
  budgetType: 'overall' | 'category';
  period: 'weekly' | 'monthly' | 'custom';
  category?: string;
  priority?: string;
  currency: string;
  limitAmount: number;
  spent: number;
  remaining: number;
  percentageUsed: number;
  transactionCount: number;
  averageTransaction: number;
  thresholds: number[];
  status: BudgetStatus;
  history: BudgetHistoryPoint[];
}

const cents = (value: unknown) => Math.round(Number(value) * 100);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const day = (value: unknown) => {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

function addMonthsClamped(anchor: Date, amount: number): Date {
  const targetMonth = anchor.getUTCMonth() + amount;
  const first = new Date(Date.UTC(anchor.getUTCFullYear(), targetMonth, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(anchor.getUTCDate(), lastDay)));
}

export function getBudgetWindow(data: Record<string, unknown>, asOfValue: string | Date, periodsBack = 0): BudgetWindow | null {
  const anchor = day(data.startDate);
  if (!anchor) return null;
  const asOf = asOfValue instanceof Date ? new Date(Date.UTC(asOfValue.getUTCFullYear(), asOfValue.getUTCMonth(), asOfValue.getUTCDate())) : day(asOfValue);
  if (!asOf) return null;
  const period = String(data.period ?? 'monthly');
  let start: Date;
  let end: Date;
  if (period === 'custom') {
    if (periodsBack > 0) return null;
    start = anchor;
    const customEnd = day(data.endDate);
    if (!customEnd || customEnd < start) return null;
    end = customEnd;
  } else if (period === 'weekly') {
    if (asOf < anchor && periodsBack > 0) return null;
    const currentIndex = Math.max(0, Math.floor((asOf.getTime() - anchor.getTime()) / (7 * 86400000)));
    if (periodsBack > currentIndex) return null;
    const index = currentIndex - periodsBack;
    start = new Date(anchor.getTime() + index * 7 * 86400000);
    end = new Date(start.getTime() + 6 * 86400000);
  } else if (period === 'monthly') {
    const monthDelta = (asOf.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + asOf.getUTCMonth() - anchor.getUTCMonth();
    let currentIndex = Math.max(0, monthDelta);
    if (addMonthsClamped(anchor, currentIndex) > asOf) currentIndex = Math.max(0, currentIndex - 1);
    if (periodsBack > currentIndex) return null;
    start = addMonthsClamped(anchor, currentIndex - periodsBack);
    end = new Date(addMonthsClamped(anchor, currentIndex - periodsBack + 1).getTime() - 86400000);
  } else return null;
  const budgetEnd = day(data.endDate);
  if (budgetEnd && end > budgetEnd) end = budgetEnd;
  const status = asOf < anchor ? 'planned' : asOf > end ? 'ended' : 'active';
  return { startDate: iso(start), endDate: iso(end), periodKey: `${iso(start)}:${iso(end)}`, status };
}

export function isExpenseApplicableToBudget(data: Record<string, unknown>, expense: Record<string, unknown>, window: BudgetWindow): boolean {
  if (expense.type !== 'expense' || expense.classificationConfirmed === false) return false;
  if (String(expense.currency ?? '').toUpperCase() !== String(data.currency ?? '').toUpperCase()) return false;
  const budgetType = String(data.budgetType ?? (data.category ? 'category' : 'overall'));
  if (budgetType === 'category' && String(expense.category ?? '').toLowerCase() !== String(data.category ?? '').toLowerCase()) return false;
  if (data.priority && expense.priority !== data.priority) return false;
  const transactionDate = day(expense.date);
  return Boolean(transactionDate && transactionDate >= day(window.startDate)! && transactionDate <= day(window.endDate)!);
}

export function calculateBudgetMetrics(budget: BudgetRecordLike, expenses: ExpenseRecordLike[], asOf: string | Date, periodsBack = 0): BudgetMetrics | null {
  const data = budget.data;
  const window = getBudgetWindow(data, asOf, periodsBack);
  if (!window) return null;
  const limitCents = cents(data.limitAmount);
  const budgetType = String(data.budgetType ?? (data.category ? 'category' : 'overall')) === 'category' ? 'category' : 'overall';
  const budgetCurrency = String(data.currency ?? '').toUpperCase();
  const category = typeof data.category === 'string' ? data.category : undefined;
  const priority = typeof data.priority === 'string' ? data.priority : undefined;
  const applicable = expenses.filter(record => {
    return isExpenseApplicableToBudget(data, record.data, window);
  });
  const spentCents = applicable.reduce((sum, record) => sum + cents(record.data.amount), 0);
  const percentage = limitCents > 0 ? spentCents / limitCents * 100 : 0;
  const thresholds = Array.isArray(data.notificationThresholds) ? data.notificationThresholds.map(Number).filter(value => value > 0 && value <= 100).sort((a, b) => a - b) : [50, 75, 90, 100];
  const status: BudgetStatus = window.status === 'planned' ? 'planned' : window.status === 'ended' ? 'ended' : percentage > 100 ? 'exceeded' : percentage >= 100 ? 'reached' : percentage >= 90 ? 'warning' : percentage >= 75 ? 'approaching' : percentage >= 50 ? 'progress' : 'under_budget';
  return {
    budgetId: String(budget._id ?? ''), settings: { ...data }, name: String(data.name ?? 'Budget'), budgetType, period: String(data.period ?? 'monthly') as 'weekly' | 'monthly' | 'custom',
    category, priority, currency: budgetCurrency, limitAmount: limitCents / 100, spent: spentCents / 100, remaining: (limitCents - spentCents) / 100,
    percentageUsed: Math.round(percentage * 100) / 100, transactionCount: applicable.length, averageTransaction: applicable.length ? Math.round(spentCents / applicable.length) / 100 : 0,
    ...window, status, thresholds, history: [],
  };
}
