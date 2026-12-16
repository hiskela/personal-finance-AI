import { normalizeMerchant, suggestExpense } from './expense-classifier';

describe('expense classification baseline', () => {
  it('suggests a food category while requesting priority confirmation', () => {
    const result = suggestExpense('weekly groceries', 'Fresh Market');
    expect(result.category).toBe('Supermarkets');
    expect(result.priority).toBe('other');
    expect(result.needsConfirmation).toBe(true);
    expect(result.method).toBe('rules');
  });

  it('uses an explicit emergency clue without inferring medical priority from healthcare alone', () => {
    expect(suggestExpense('hospital appointment').priority).toBe('other');
    expect(suggestExpense('emergency room visit').priority).toBe('emergency');
  });

  it('normalizes merchant names for confirmed history matching', () => {
    expect(normalizeMerchant('Fresh-Market, Addis!')).toBe('fresh market addis');
  });
});
