export const CyclePeriods = ['Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2', 'Year'] as const;

export type CyclePeriod = (typeof CyclePeriods)[number];
export type CycleFrequency = 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'AD_HOC';

export function currentCycleYearMinimum(now = new Date()): number {
  return now.getUTCFullYear() - 1;
}

export function deriveCyclePeriod(
  frequency: CycleFrequency,
  startDate: Date,
): CyclePeriod {
  const month = startDate.getUTCMonth() + 1;
  if (frequency === 'ANNUAL') return 'Year';
  if (frequency === 'HALF_YEARLY') return month <= 6 ? 'H1' : 'H2';
  if (month <= 3) return 'Q1';
  if (month <= 6) return 'Q2';
  if (month <= 9) return 'Q3';
  return 'Q4';
}

export function deriveCycleYear(startDate: Date): number {
  return startDate.getUTCFullYear();
}

export function resolveCyclePeriodYear<T extends { frequency: CycleFrequency; startDate: Date }>(
  cycle: T & { period?: string; year?: number },
): T & { period: string; year: number } {
  return {
    ...cycle,
    period: cycle.period ?? deriveCyclePeriod(cycle.frequency, cycle.startDate),
    year: cycle.year ?? deriveCycleYear(cycle.startDate),
  };
}
