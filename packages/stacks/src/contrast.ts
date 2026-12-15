// The 5 contrast checks of a livery (FR-8 of the three-pane PRD, board Branding): WCAG 2.2 AA,
// on the tints that CSS color-mix(in oklab, …) gives, so the checks see the colours of the page.
// The math of oklab: https://bottosson.github.io/posts/oklab/. The ratio:
// https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio.

export type Rgb = readonly [number, number, number]

/** The bytes of a #rrggbb colour. */
export function parseHex(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const toLinear = (byte: number) => {
  const c = byte / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const toByte = (linear: number) => {
  const c = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055
  return Math.round(Math.min(1, Math.max(0, c)) * 255)
}

function toOklab([r, g, b]: Rgb): Rgb {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromOklab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    toByte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toByte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

/** `color-mix(in oklab, x p%, y)` as bytes. */
export function oklabMix(x: string, percent: number, y: string): Rgb {
  const [ax, bx] = [toOklab(parseHex(x)), toOklab(parseHex(y))]
  const t = percent / 100
  const mix = (i: 0 | 1 | 2) => ax[i] * t + bx[i] * (1 - t)
  return fromOklab([mix(0), mix(1), mix(2)])
}

const luminance = ([r, g, b]: Rgb) =>
  0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)

/** The WCAG 2.2 contrast ratio of two colours, from 1 to 21. */
export function contrastRatio(one: Rgb, two: Rgb): number {
  const [a, b] = [luminance(one), luminance(two)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export interface ContrastCheck {
  /** Where the colours meet on the page. */
  where: string
  /** The text colour and the ground of the sample. */
  fg: Rgb
  bg: Rgb
  ratio: number
  /** The ratio that WCAG 2.2 AA needs for body text. */
  needs: number
  pass: boolean
}

const WHITE: Rgb = [255, 255, 255]
/** --foreground and --muted-foreground of the light theme of Kiln. */
const INK: Rgb = [28, 25, 23]
const MUTED: Rgb = [95, 88, 81]
const AA = 4.5

/** The 5 checks of a livery: the places where a brand colour meets text (board Branding). */
export function liveryChecks(accent: string, paper: string): ContrastCheck[] {
  const check = (where: string, fg: Rgb, bg: Rgb): ContrastCheck => {
    const ratio = contrastRatio(fg, bg)
    return { where, fg, bg, ratio, needs: AA, pass: ratio >= AA }
  }
  const color = parseHex(accent)
  return [
    check('Links, tabs and the focus ring on the page', color, WHITE),
    check('Text on an accent button', WHITE, color),
    check(
      'The selected row in the sidebar',
      oklabMix(accent, 72, '#000000'),
      oklabMix(accent, 13, '#ffffff'),
    ),
    check('Grey text on the paper', MUTED, parseHex(paper)),
    check('A label on an In review bar', INK, oklabMix(accent, 45, '#ffffff')),
  ]
}
