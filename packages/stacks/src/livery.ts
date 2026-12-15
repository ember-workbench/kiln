// The livery of a team (D3 of the three-pane plan, FR-7, ADR-0009): the name, the accent, the
// paper and the logo. Kiln reads it from the Kiln server first, then from the `livery` block of
// `.skillsaw/config.json` of the repo, then it uses the Kiln look. Each source is input from
// outside, so each value is strict: a bad value is dropped, and the next source gives that value.
import { defineValue, orMissing, readValue, text, textWhere } from '@kiln/github'
import type { KilnServerPort } from '@kiln/host'

export interface Livery {
  /** The name of the brand: 40 characters or fewer. */
  name: string
  /** The accent, as #rrggbb. */
  accent: string
  /** The accent of the dark theme, as #rrggbb, or null: the app then mixes the accent with white. */
  accentDark: string | null
  /** The ground of the sidebar and the inspector, as #rrggbb. */
  paper: string
  /** A cleaned SVG, or a PNG as a data URI, or null: the first letter of the name shows. */
  logo: string | null
}

/** The values of one source that Kiln could read. A value that is not there was bad or absent. */
export type LiveryPart = Partial<{ [K in keyof Livery]: NonNullable<Livery[K]> }>

/** The Kiln look: the last source. */
export const KILN_LIVERY: Readonly<Livery> = Object.freeze({
  name: 'Kiln',
  accent: '#b45309',
  accentDark: '#f59e0b',
  paper: '#f5f4f1',
  logo: null,
})

/** The presets of the White label screen (board Branding): the name, the accent and the paper. */
export const LIVERY_PRESETS: readonly Readonly<Pick<Livery, 'name' | 'accent' | 'paper'>>[] = [
  { name: 'Kiln', accent: '#b45309', paper: '#f5f4f1' },
  { name: 'Acme Review', accent: '#2f5bd3', paper: '#f2f4f8' },
  { name: 'Northwind', accent: '#0f766e', paper: '#eff5f3' },
]

interface LiveryWire {
  name?: string
  accent?: string
  accentDark?: string
  paper?: string
  logo?: string
}

const HEX = /^#[0-9a-f]{6}$/i
const hex = () => textWhere('a hex colour (#rrggbb)', raw => HEX.test(raw))

/** The strict value of a livery block. `readLivery` reads it one key at a time. */
export const LiveryValue = defineValue<LiveryWire>('livery', {
  name: orMissing(
    textWhere('a name of 40 characters or fewer', raw => {
      const name = raw.trim()
      return name.length > 0 && [...name].length <= 40
    }),
  ),
  accent: orMissing(hex()),
  accentDark: orMissing(hex()),
  paper: orMissing(hex()),
  logo: orMissing(text()),
})

const KEYS = ['name', 'accent', 'accentDark', 'paper', 'logo'] as const
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/
/** A logo larger than this is refused: a livery is a small value. */
const MAX_LOGO = 100_000

const isObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

/**
 * Removes the parts of an SVG that can run code or load a file from outside: scripts, styles,
 * foreign objects, event attributes, and each link or url() that is not a part of the file
 * (from `safeSvg` of Skillsaw, with the outside links too). Null when the text is not an SVG.
 * The app also shows the logo only in an <img>, where an SVG runs no script and loads nothing.
 */
export function safeSvg(svg: string): string | null {
  if (svg.length > MAX_LOGO) return null
  const clean = svg
    .replace(/<\?xml[^>]*\?>/gi, '')
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<style[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(
      /\s([a-z][\w:-]*)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,
      (attr, name: string, quoted: string) => {
        const value = quoted.replace(/^["']|["']$/g, '').trim()
        if (/^on/i.test(name)) return ''
        if (/^(xlink:)?href$|^src$/i.test(name) && !value.startsWith('#')) return ''
        if (/url\(\s*["']?(?!#)/i.test(value)) return ''
        return attr
      },
    )
    .trim()
  // The regex clean misses some forms (a tag with no end, an attribute after "/"), so a logo
  // with any trace of a script after the clean goes, all of it.
  if (RISKY.test(clean)) return null
  return /^<svg[\s>/]/i.test(clean) ? clean : null
}

/** A tag, an attribute or a URL that can run a script or load a file. */
const RISKY =
  /<\s*\/?\s*(?:script|style|foreignobject|iframe|embed|object|set|animate\w*|handler|listener)\b|[\s/"']on[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i

/** The source of the <img> of a logo. */
export function logoSrc(logo: string): string {
  return PNG.test(logo) ? logo : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo)}`
}

function readKey(key: (typeof KEYS)[number], raw: unknown): string | null {
  try {
    const value = readValue(LiveryValue, { [key]: raw }).value[key]
    if (value === undefined) return null
    if (key === 'name') return value.trim()
    if (key === 'logo') return PNG.test(value) && value.length <= MAX_LOGO ? value : safeSvg(value)
    return value.toLowerCase()
  } catch {
    return null
  }
}

/** Reads a livery block: each good value, and no bad one. */
export function readLivery(raw: unknown): LiveryPart {
  if (!isObject(raw)) return {}
  const part: Record<string, string> = {}
  for (const key of KEYS) {
    if (raw[key] === undefined) continue
    const value = readKey(key, raw[key])
    if (value !== null) part[key] = value
  }
  return part as LiveryPart
}

/**
 * The livery block of the text of `.skillsaw/config.json`. Its `logo` is a path in the repo,
 * and Kiln does not read that file.
 * shortcut: a repo logo needs one more blob in the links query; read it when a team asks for it.
 */
export function liveryOfConfig(config: string | null): LiveryPart {
  if (config === null) return {}
  try {
    const parsed: unknown = JSON.parse(config)
    if (!isObject(parsed)) return {}
    const { logo: _path, ...part } = readLivery(parsed.livery)
    return part
  } catch {
    return {}
  }
}

/**
 * The livery of the sources, in their order: each value from the first source that has it, then
 * the Kiln look. The dark accent comes with the accent, from the same source, so a blue accent
 * never gets the amber of Kiln in the dark theme.
 */
export function pickLivery(...sources: LiveryPart[]): Livery {
  const first = <K extends keyof LiveryPart>(key: K) =>
    sources.find(s => s[key] !== undefined)?.[key]
  const withAccent = sources.find(s => s.accent !== undefined)
  return {
    name: first('name') ?? KILN_LIVERY.name,
    accent: withAccent?.accent ?? KILN_LIVERY.accent,
    accentDark: withAccent ? (withAccent.accentDark ?? null) : KILN_LIVERY.accentDark,
    paper: first('paper') ?? KILN_LIVERY.paper,
    logo: first('logo') ?? null,
  }
}

/** The path of the team livery on the Kiln server. 404 when the team has none. */
export const LIVERY_PATH = '/team/livery'

/**
 * The team livery of the Kiln server, and its choice of "Built on Kiln" (null with no choice). A
 * build with no server, a 404, another status or a throw gives no value, so the next source
 * decides (D-3 of ADR-0009).
 */
export async function loadTeamLivery(
  server: KilnServerPort | undefined,
): Promise<{ livery: LiveryPart; builtOnKiln: boolean | null }> {
  const none = { livery: {}, builtOnKiln: null }
  if (!server) return none
  try {
    const answer = await server.request('GET', LIVERY_PATH)
    if (answer.status !== 200) return none
    const builtOnKiln = isObject(answer.body) ? answer.body['builtOnKiln'] : undefined
    return {
      livery: readLivery(answer.body),
      builtOnKiln: typeof builtOnKiln === 'boolean' ? builtOnKiln : null,
    }
  } catch {
    return none
  }
}

/** The team livery of the Kiln server, with no choice of "Built on Kiln". */
export async function loadServerLivery(server: KilnServerPort | undefined): Promise<LiveryPart> {
  return (await loadTeamLivery(server)).livery
}
