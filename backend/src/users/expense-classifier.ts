export const EXPENSE_CATEGORIES = [
  'Supermarkets', 'Restaurants', 'Food delivery', 'Rent', 'Electricity', 'Water', 'Internet',
  'Fuel', 'Public transport', 'Vehicle maintenance', 'Medicine', 'Hospitals', 'Medical services',
  'Education', 'Entertainment', 'Shopping', 'Personal care', 'Communication', 'Family support',
  'Financial obligations', 'Other',
] as const;
export const SPENDING_PRIORITIES = ['need', 'want', 'emergency', 'other'] as const;

export interface ExpenseSuggestion {
  category: string;
  priority: string;
  confidence: number;
  method: 'rules' | 'previous_user_confirmed';
  needsConfirmation: boolean;
  explanation: string;
}

export function normalizeMerchant(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function suggestExpense(description: unknown, merchant?: unknown): ExpenseSuggestion {
  const text = normalizeMerchant(`${String(merchant ?? '')} ${String(description ?? '')}`);
  const rules: Array<[RegExp, string, string]> = [
    [/\b(supermarket|grocery|groceries|market|minimart)\b/, 'Supermarkets', 'Merchant or description mentions grocery shopping'],
    [/\b(restaurant|cafe|coffee|diner|bakery)\b/, 'Restaurants', 'Merchant or description mentions dining'],
    [/\b(delivery|takeaway|takeout|food app)\b/, 'Food delivery', 'Merchant or description mentions prepared food delivery'],
    [/\b(rent|landlord)\b/, 'Rent', 'Description mentions rent'],
    [/\b(electricity|power bill|electric bill)\b/, 'Electricity', 'Description mentions electricity'],
    [/\b(water bill|water utility)\b/, 'Water', 'Description mentions water service'],
    [/\b(internet|broadband|wifi bill)\b/, 'Internet', 'Description mentions internet service'],
    [/\b(fuel|gas station|petrol|diesel)\b/, 'Fuel', 'Merchant or description mentions fuel'],
    [/\b(bus|metro|train|transit|public transport)\b/, 'Public transport', 'Description mentions public transport'],
    [/\b(repair|mechanic|vehicle service|car service)\b/, 'Vehicle maintenance', 'Description mentions vehicle maintenance'],
    [/\b(pharmacy|drugstore|medicine|medication)\b/, 'Medicine', 'Merchant or description mentions medicine'],
    [/\b(hospital|emergency room|clinic|doctor|medical)\b/, 'Medical services', 'Description mentions a medical service'],
    [/\b(school|tuition|course|university|education)\b/, 'Education', 'Description mentions education'],
    [/\b(cinema|movie|concert|game|streaming|entertainment)\b/, 'Entertainment', 'Description mentions entertainment'],
    [/\b(salon|barber|cosmetic|personal care)\b/, 'Personal care', 'Description mentions personal care'],
    [/\b(phone bill|mobile plan|airtime|telecom)\b/, 'Communication', 'Description mentions communication service'],
    [/\b(family|dependent|child support)\b/, 'Family support', 'Description mentions family support'],
    [/\b(loan payment|debt payment|bank fee|interest)\b/, 'Financial obligations', 'Description mentions a financial obligation'],
    [/\b(shop|store|retail|clothing|apparel)\b/, 'Shopping', 'Description mentions retail shopping'],
  ];
  const matched = rules.find(([pattern]) => pattern.test(text));
  const category = matched?.[1] ?? 'Other';
  const explicitEmergency = /\b(emergency|urgent care|ambulance)\b/.test(text);
  const want = /\b(cinema|movie|concert|game|streaming|entertainment|vacation|holiday)\b/.test(text);
  const priority = explicitEmergency ? 'emergency' : want ? 'want' : 'other';
  const priorityConfidence = explicitEmergency || want ? 0.82 : 0.35;
  const categoryConfidence = matched ? 0.76 : 0.25;
  const confidence = Math.min(categoryConfidence, priorityConfidence);
  return {
    category,
    priority,
    confidence,
    method: 'rules',
    needsConfirmation: confidence < 0.75,
    explanation: matched?.[2] ?? 'No strong category clue found; please choose a category and priority.',
  };
}
