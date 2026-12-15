const DURATION_PATTERN = /^(\d+)(ms|s|m|h|d)?$/i;

const MULTIPLIERS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(
  duration: string,
  fallbackMs = 7 * 24 * 60 * 60 * 1000,
): number {
  const trimmed = duration.trim();
  const match = DURATION_PATTERN.exec(trimmed);
  if (!match) {
    return fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const multiplier = MULTIPLIERS[unit];

  if (!Number.isFinite(amount) || amount <= 0 || !multiplier) {
    return fallbackMs;
  }

  return amount * multiplier;
}
