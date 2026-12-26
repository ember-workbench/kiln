/** The days of an estimate. An estimate in hours is a fraction of a day: two decimals at most. */
export const short = (days: number | null): number | null =>
  days === null ? null : Number(days.toFixed(2))
