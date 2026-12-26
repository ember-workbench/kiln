/**
 * The colour that the browser computes for a CSS colour expression, for example
 * `color-mix(in oklab, #2f5bd3 13%, #fff)`. A part of the page with the same colour reads the
 * same string, so a test can compare the two.
 */
export function cssColor(expression: string): string {
  const probe = document.createElement('span')
  probe.style.color = expression
  document.body.append(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}

/** Sets the two values of a livery on the page, as the livery service does. */
export function paintLivery(accent: string, paper: string): void {
  document.documentElement.style.setProperty('--livery-accent', accent)
  document.documentElement.style.setProperty('--livery-paper', paper)
}

/** Removes the livery of `paintLivery`, so the next test has the Kiln look. */
export function clearLivery(): void {
  document.documentElement.style.removeProperty('--livery-accent')
  document.documentElement.style.removeProperty('--livery-paper')
}
