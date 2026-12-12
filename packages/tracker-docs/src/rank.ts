// The rank of an issue in a list: a string that sorts between two other ranks, so a move writes
// one key only. Dovetail and Lattice have no such helper, so Kiln has this small one.

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** A rank never ends in 0, so a rank before it always exists. */
export const RANK = /^[0-9A-Za-z]*[1-9A-Za-z]$/

/**
 * A rank after `before` and before `after`. Null is the start or the end of the list. Two peers
 * can get the same rank: the readers then sort by the ID.
 */
export function rankBetween(before: string | null, after: string | null): string {
  const lower = before ?? ''
  let upper = after
  if (upper !== null && lower >= upper)
    throw new RangeError(`no rank between ${lower} and ${upper}`)
  let rank = ''
  for (let i = 0; ; i++) {
    const lo = i < lower.length ? DIGITS.indexOf(lower[i]!) : 0
    const hi = upper === null ? DIGITS.length : DIGITS.indexOf(upper[i]!)
    if (hi - lo > 1) return rank + DIGITS[Math.floor((lo + hi) / 2)]
    rank += DIGITS[lo]
    // The rank is now under `upper` for each digit that comes next.
    if (hi - lo === 1) upper = null
  }
}
