/**
 * A count of days for a text, with at most two decimals. An estimate can be in hours, so the days
 * are fractions, and a sum of fractions has a long tail (0.1 + 0.2 = 0.30000000000000004).
 */
export const shortDays = (days: number): number => Number(days.toFixed(2))
