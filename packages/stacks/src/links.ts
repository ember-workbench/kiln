// The links of a pull request to its issue and its plan (FR-7). Kiln finds the issue ID with
// the rules of Linear, then reads it in links.json of the knowledge base of the repo. skillsaw
// tree build writes that file next to tree.json: version 1, or version 2 with the estimates, the
// team and the state of each work item (Kiln Tracker FR-7).
//
// The magic words are an assumption of the plan: linear.app cannot be read from the build
// machine, so the list is the union of what the search results of FR-7 give. Only the keys of a
// links file count, so a word such as release-2026 never becomes an issue.
import type { LiveryPart } from './livery.ts'
import {
  UnreadableAnswer,
  defineValue,
  entries,
  httpsUrl,
  list,
  num,
  one,
  orMissing,
  orNull,
  readValue,
  text,
  type Read,
  type ValueClass,
} from '@kiln/github'
import type { PullRequest } from './model.ts'
import { Gap, IssueSource } from './enums.ts'

/** The versions of links.json that Kiln reads (Kiln Tracker FR-7). */
export const LINKS_VERSIONS = [1, 2, 3] as const
export type LinksVersion = (typeof LINKS_VERSIONS)[number]

/**
 * The three estimates of a work item in days to Live (Kiln Tracker FR-5, links.json version 3).
 * A card with no range has no minimum and no maximum.
 */
export interface LinkedEstimate {
  min: number | null
  median: number
  max: number | null
}

/** A work item of links.json, as Kiln reads it. Version 1 has no estimate, team or state. */
export interface LinkedItem {
  title: string
  issue: string | null
  reqs: string[]
  decisions: string[]
  adrs: string[]
  depends: string[]
  estimate: LinkedEstimate | null
  team: string | null
  /** The state category of the card, as skillsaw writes it, or null. */
  state: string | null
}

export interface LinkedPage {
  title: string
  kind: string
  path: string
  onePager: string | null
  /** The project or epic of the page: `name` is its name in the tracker, for example "Lattice". */
  tracker: { kind: string; url: string; name?: string | undefined } | null
}

/** The counts of one side of a recurrence: [pull requests in the group, polished pull requests]. */
export interface InsightRecurrence {
  before: number[]
  after: number[]
}

/** One evidence finding of a group: the finding of a polish round of an evidence pull request. */
export interface InsightFinding {
  pr: number
  round: number
  branch: string
  /** The date of the round, as YYYY-MM-DD. */
  date: string
  text: string
  /** The file and the line, for example "packages/core/src/config.ts:88". */
  path: string
  /** fixed, accepted or open. */
  state: string
}

/** The replay of a check: the evidence lines that it flags, and its new hits on main. */
export interface InsightReplay {
  flagged: number
  newHits: number
}

/** Why the team dismissed a group, and when (YYYY-MM-DD). */
export interface InsightDismissal {
  on: string
  reason: string
}

/**
 * A Coder insights group of links.json (FR-11), by its ID. Each link is https. The board
 * InsightsCoder of the design canvas also shows why, the findings, the replay and the dismissal.
 * They are optional, because FR-11 does not list them and skillsaw does not write them yet.
 */
export interface LinkedInsight {
  title: string
  kind: string
  state: string
  /** The URL of the insight pull request, or null. */
  pr: string | null
  /** The numbers of the evidence pull requests. */
  evidence: number[]
  recurrence: InsightRecurrence | null
  /** Why this kind of fix, or null. */
  why: string | null
  findings: InsightFinding[]
  replay: InsightReplay | null
  dismissed: InsightDismissal | null
}

/** links.json of a knowledge base, as Kiln reads it: version 1, 2 or 3. */
export interface LinksFile {
  version: LinksVersion
  tracker: { kind?: string; space?: string; issueUrl?: string } | null
  issues: Record<string, string[]>
  items: Record<string, LinkedItem>
  pages: Record<string, LinkedPage>
  /** The Coder insights groups. A file with no insights key has none (FR-11). */
  insights: Record<string, LinkedInsight>
}

/** A work item on the wire, version 1. */
interface ItemWire {
  title: string
  issue: string | null
  reqs: string[]
  decisions: string[]
  adrs: string[]
  depends: string[]
}

/**
 * A work item on the wire, version 2 or 3: skillsaw adds the estimates, the team and the state.
 * The estimates of version 2 are in points, and of version 3 in days.
 */
interface ItemWireV2 extends ItemWire {
  min: number | null
  median: number
  max: number | null
  team: string
  state: string | null
}

/** An insight on the wire: skillsaw leaves out each part that has no value. */
interface InsightWire extends Omit<
  LinkedInsight,
  'pr' | 'recurrence' | 'why' | 'findings' | 'replay' | 'dismissed'
> {
  pr: string | undefined
  recurrence: InsightRecurrence | undefined
  why: string | undefined
  findings: InsightFinding[] | undefined
  replay: InsightReplay | undefined
  dismissed: InsightDismissal | undefined
}

/** links.json on the wire, with the items of its version. */
interface FileWire<Item> extends Omit<LinksFile, 'version' | 'items' | 'insights'> {
  version: number
  items: Record<string, Item>
  insights: Record<string, InsightWire> | undefined
}

const itemFields = {
  title: text(),
  issue: orNull(httpsUrl()),
  reqs: list(text()),
  decisions: list(text()),
  adrs: list(text()),
  depends: list(text()),
}

/**
 * The value of links.json with the items of one version (rebuild WI-6). Kiln opens each link of
 * the file, so each one is https: an item or a page with another link is left out, and the other
 * links show.
 */
const TrackerValue = defineValue<NonNullable<LinksFile['tracker']>>('links-tracker', {
  kind: orMissing(text()),
  space: orMissing(text()),
  issueUrl: orMissing(httpsUrl()),
})

const PageValue = defineValue<LinkedPage>('linked-page', {
  title: text(),
  kind: text(),
  path: text(),
  onePager: orNull(text()),
  tracker: orNull(
    one(
      defineValue<NonNullable<LinkedPage['tracker']>>('page-tracker', {
        kind: text(),
        url: httpsUrl(),
        name: orMissing(text()),
      }),
    ),
  ),
})

const InsightValue = defineValue<InsightWire>('linked-insight', {
  title: text(),
  kind: text(),
  state: text(),
  pr: orMissing(httpsUrl()),
  evidence: list(num()),
  recurrence: orMissing(
    one(
      defineValue<InsightRecurrence>('insight-recurrence', {
        before: list(num()),
        after: list(num()),
      }),
    ),
  ),
  why: orMissing(text()),
  // Strict: a bad finding leaves out its group only, because the insights are forgiving entries.
  findings: orMissing(
    list(
      one(
        defineValue<InsightFinding>('insight-finding', {
          pr: num(),
          round: num(),
          branch: text(),
          date: text(),
          text: text(),
          path: text(),
          state: text(),
        }),
      ),
    ),
  ),
  replay: orMissing(
    one(defineValue<InsightReplay>('insight-replay', { flagged: num(), newHits: num() })),
  ),
  dismissed: orMissing(
    one(defineValue<InsightDismissal>('insight-dismissal', { on: text(), reason: text() })),
  ),
})

function fileValue<Item>(type: string, item: ValueClass<Item>): ValueClass<FileWire<Item>> {
  return defineValue<FileWire<Item>>(type, {
    version: num(),
    tracker: orNull(one(TrackerValue)),
    issues: entries(list(text())),
    items: entries(one(item)),
    pages: entries(one(PageValue)),
    insights: orMissing(entries(one(InsightValue))),
  })
}

/** The value of links.json version 1. */
export const LinksFileValue = fileValue<ItemWire>(
  'links-file',
  defineValue<ItemWire>('linked-item', itemFields),
)

/** The value of links.json version 2 or 3 (Kiln Tracker FR-7). */
export const LinksFileV2Value = fileValue<ItemWireV2>(
  'links-file-v2',
  defineValue<ItemWireV2>('linked-item-v2', {
    ...itemFields,
    min: orNull(num()),
    median: num(),
    max: orNull(num()),
    team: text(),
    state: orNull(text()),
  }),
)

/** The knowledge base of one repo, as Kiln reads it from the default branch. */
export interface RepoDocs {
  /** The folder of links.json and tree.json. */
  folder: string
  links: Read<LinksFile>
  /** The claude.ai link of each published page, by page key. */
  published: Record<string, string>
  /** tracker.pagesUrl of the config, or null. */
  pagesUrl: string | null
}

/** The links of one repo: read, not there, or a read that failed. */
export type RepoLinks =
  | { state: 'ok'; docs: RepoDocs; livery?: LiveryPart }
  | { state: 'none'; livery?: LiveryPart }
  | { state: 'error'; message: string }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseJson(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const readItem = (item: Read<ItemWire>): Read<LinkedItem> => ({
  title: item.title,
  issue: item.issue,
  reqs: item.reqs,
  decisions: item.decisions,
  adrs: item.adrs,
  depends: item.depends,
  estimate: null,
  team: null,
  state: null,
})

/** Version 2: the estimates are in points, so Kiln does not read them as days. */
const readItemV2 = (item: Read<ItemWireV2>): Read<LinkedItem> => ({
  ...readItem(item),
  team: item.team,
  state: item.state,
})

/** Version 3: a median of 0 is a card with no estimate, because skillsaw writes 0 for it. */
const readItemV3 = (item: Read<ItemWireV2>): Read<LinkedItem> => ({
  ...readItemV2(item),
  estimate: item.median > 0 ? { min: item.min, median: item.median, max: item.max } : null,
})

/** A group with null for each part that is not there. Plain objects: the page compares them. */
const readInsight = (entry: Read<InsightWire>): Read<LinkedInsight> => ({
  title: entry.title,
  kind: entry.kind,
  state: entry.state,
  pr: entry.pr ?? null,
  evidence: entry.evidence,
  recurrence: entry.recurrence ?? null,
  why: entry.why ?? null,
  findings: (entry.findings ?? []).map(({ pr, round, branch, date, text, path, state }) => ({
    pr,
    round,
    branch,
    date,
    text,
    path,
    state,
  })),
  replay: entry.replay ? { flagged: entry.replay.flagged, newHits: entry.replay.newHits } : null,
  dismissed: entry.dismissed ? { on: entry.dismissed.on, reason: entry.dismissed.reason } : null,
})

/** The file of a version, read, with its items in the form of Kiln. */
function readFile<Item>(
  value: ValueClass<FileWire<Item>>,
  version: LinksVersion,
  raw: unknown,
  item: (item: Read<Item>) => Read<LinkedItem>,
): Read<LinksFile> {
  const file = readValue(value, raw).value as Read<FileWire<Item>>
  const items: Record<string, Read<LinkedItem>> = {}
  for (const [key, entry] of Object.entries(file.items as Record<string, Read<Item>>))
    items[key] = item(entry)
  const insights: Record<string, Read<LinkedInsight>> = {}
  for (const [key, entry] of Object.entries(file.insights ?? {})) insights[key] = readInsight(entry)
  return { version, tracker: file.tracker, issues: file.issues, items, pages: file.pages, insights }
}

/** The value of a links file, with its version. It refuses a file of another version (FR-7). */
function versionedFile(text: string): { value: unknown; version: LinksVersion } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('links.json is not valid JSON.')
  }
  const version = isObject(value) ? value.version : undefined
  if (version !== 1 && version !== 2 && version !== 3)
    throw new Error(
      `links.json has the version ${version === undefined ? 'none' : String(version)}. Kiln reads the versions ${LINKS_VERSIONS.join(', ')}.`,
    )
  return { value, version }
}

/** Reads links.json, version 1, 2 or 3. It refuses a file of another version (FR-7). */
export function parseLinks(text: string): Read<LinksFile> {
  const { value, version } = versionedFile(text)
  try {
    return version === 1
      ? readFile(LinksFileValue, 1, value, readItem)
      : readFile(LinksFileV2Value, version, value, version === 2 ? readItemV2 : readItemV3)
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read links.json: ${error.reason}.`, { cause: error })
    throw error
  }
}

/** The kind folders of skillsaw, by kind (KINDS in src/core/kinds.ts of skillsaw). */
const KIND_DIRS: Record<string, string> = {
  adr: 'docs/adr',
  prd: 'docs/prd',
  'one-pager': 'docs/one-pagers',
  walkthrough: 'docs/walkthroughs',
  quality: 'docs/quality',
  'design-review': 'docs/design-reviews',
  triage: 'docs/triage',
}

function commonParent(dirs: string[]): string {
  const parents = dirs.map(d => d.split('/').slice(0, -1))
  const first = parents[0] ?? []
  let n = 0
  while (n < first.length && parents.every(p => p[n] === first[n])) n++
  return first.slice(0, n).join('/')
}

/**
 * The folder of links.json in a repo, from the text of `.skillsaw/config.json` (or null). This is
 * the rule of `docsFolders` in src/core/config.ts of skillsaw: docs.tree, else the common parent
 * of the kind folders, else docs.
 */
export function treeFolder(configText: string | null): string {
  const config = parseJson(configText)
  const docs = isObject(config) && isObject(config.docs) ? config.docs : {}
  const given = (key: string) => (typeof docs[key] === 'string' ? (docs[key] as string) : '')
  if (given('tree')) return given('tree')
  const parent = commonParent(Object.keys(KIND_DIRS).filter(given).map(given))
  const folders = Object.entries(KIND_DIRS).map(([kind, dir]) => {
    if (given(kind)) return given(kind)
    return parent ? `${parent}/${dir.split('/').at(-1)}` : dir
  })
  return commonParent(folders) || 'docs'
}

const isHttps = (url: unknown): url is string => typeof url === 'string' && /^https:\/\//.test(url)

/** The https link of each published page of tree.json. */
function publishedOf(text: string | null): Record<string, string> {
  const tree = parseJson(text)
  const published: Record<string, string> = {}
  if (!isObject(tree) || !isObject(tree.published)) return published
  for (const [key, entry] of Object.entries(tree.published))
    if (isObject(entry) && isHttps(entry.url)) published[key] = entry.url
  return published
}

/** The knowledge base of a repo from the text of its files. */
export function repoDocs(files: {
  folder: string
  links: Read<LinksFile>
  tree: string | null
  config: string | null
}): RepoDocs {
  const config = parseJson(files.config)
  const pagesUrl =
    isObject(config) && isObject(config.tracker) ? config.tracker.pagesUrl : undefined
  return {
    folder: files.folder,
    links: files.links,
    published: publishedOf(files.tree),
    pagesUrl: isHttps(pagesUrl) ? pagesUrl : null,
  }
}

/** The URL that opens a page: its claude.ai link, else its path under pagesUrl, else null. */
export function pageUrl(docs: RepoDocs, key: string, anchor?: string): string | null {
  const hash = anchor ? `#${anchor}` : ''
  const published = docs.published[key]
  if (published) return `${published}${hash}`
  const path = docs.links.pages[key]?.path
  if (docs.pagesUrl && path) return `${docs.pagesUrl.replace(/\/$/, '')}/${path}${hash}`
  return null
}

/** The report page of a polish round in the knowledge base (FR-16). */
export interface ReportPage {
  /** The page key: `quality/<folder>`. */
  key: string
  /** The path of the page in the repo. */
  path: string
  /** The address of the page under pagesUrl, or null. */
  url: string | null
}

// One folder name under quality/, with no "..", no ":" and no "/": the key comes from tree.json at
// the head of the pull request, so Kiln reads no other file with it.
const REPORT_KEY = /^quality\/(?!\.\.?$)[A-Za-z0-9._-]+$/

/**
 * The report page of a rung, from the `url` of the rung: a page key in the quality folder
 * (`report=repo` of skillsaw). Null for a claude.ai link or another key.
 */
export function reportPage(docs: RepoDocs, url: string): ReportPage | null {
  if (!REPORT_KEY.test(url) || url.includes('..')) return null
  const path = `${docs.folder}/${url}/index.html`
  const published = docs.published[url]
  const base = docs.pagesUrl?.replace(/\/$/, '')
  return { key: url, path, url: published ?? (base ? `${base}/${path}` : null) }
}

const KEY = /^[A-Z][A-Z0-9_]*$/
const ISSUE_KEY = /^([A-Z][A-Z0-9_]*)-\d+$/

/** The issue keys of the links files: the space of each tracker and the key of each issue. */
export function knownKeys(repos: Iterable<RepoLinks>): Set<string> {
  const keys = new Set<string>()
  for (const repo of repos) {
    if (repo.state !== 'ok') continue
    const space = repo.docs.links.tracker?.space
    if (space && KEY.test(space)) keys.add(space)
    for (const id of Object.keys(repo.docs.links.issues)) {
      const key = ISSUE_KEY.exec(id)?.[1]
      if (key) keys.add(key)
    }
  }
  return keys
}

/** The closing words, then the words that link with no close. */
const MAGIC_WORDS = [
  'close',
  'closes',
  'closed',
  'closing',
  'fix',
  'fixes',
  'fixed',
  'fixing',
  'resolve',
  'resolves',
  'resolved',
  'resolving',
  'complete',
  'completes',
  'completed',
  'completing',
  'implement',
  'implements',
  'implemented',
  'implementing',
  'ref',
  'refs',
  'references',
  'part of',
  'related to',
  'relates to',
  'contributes to',
  'toward',
  'towards',
]

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export interface FoundIssue {
  /** ABC-123, or owner/name#123 for a GitHub issue. */
  id: string
  source: IssueSource
  /** The text that names the issue: the branch, the title, or the words of the description. */
  quote: string
}

type IssueText = Pick<PullRequest, 'repo' | 'head' | 'title' | 'body'>

/** The issue in the branch name, else in the title. `alternatives` is not empty. */
function namedIssue(pr: IssueText, alternatives: string): FoundIssue | null {
  const named = new RegExp(`(?<![A-Za-z0-9])(${alternatives})-(\\d+)(?!\\d)`, 'i')
  for (const [source, text] of [
    [IssueSource.Branch, pr.head],
    [IssueSource.Title, pr.title],
  ] as const) {
    const match = named.exec(text)
    if (match) return { id: `${match[1]!.toUpperCase()}-${match[2]}`, source, quote: text }
  }
  return null
}

/** The first issue after a magic word in the description. */
function describedIssue(pr: IssueText, alternatives: string): FoundIssue | null {
  const words = [...MAGIC_WORDS]
    .sort((a, b) => b.length - a.length)
    .map(word => escape(word).replace(/ /g, '\\s+'))
    .join('|')
  const ids = [
    ...(alternatives ? [`(${alternatives})-(\\d+)(?!\\d)`] : []),
    '([A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+)?#(\\d+)(?!\\d)',
  ].join('|')
  // The colon keeps the two runs of white space apart: side by side, they are very slow.
  const magic = new RegExp(`(?<![A-Za-z])(?:${words})\\s*(?::\\s*)?\\[?(?:${ids})`, 'gi')
  for (const match of pr.body.matchAll(magic)) {
    const [quote, key, number, repo, issue] = match
    const id = key ? `${key.toUpperCase()}-${number}` : `${repo ?? pr.repo}#${issue}`
    return { id, source: IssueSource.Description, quote: quote.replace(/\s+/g, ' ') }
  }
  return null
}

/**
 * The issue of a pull request, by the rules of Linear: an ID in the branch name, else in the
 * title, else after a magic word in the description. A GitHub issue counts only after a magic
 * word. Only an ID with a known key counts, and the case does not matter.
 */
export function findIssue(pr: IssueText, keys: Set<string>): FoundIssue | null {
  const alternatives = [...keys].map(escape).join('|')
  return (alternatives ? namedIssue(pr, alternatives) : null) ?? describedIssue(pr, alternatives)
}

export interface PageLink {
  key: string
  title: string
  url: string | null
}

export interface ItemLink {
  /** prd/<dir>#WI-n */
  key: string
  /** WI-n */
  id: string
  title: string
  reqs: string[]
  decisions: string[]
  url: string | null
  prd: PageLink
}

export interface AdrLink extends PageLink {
  /** ADR-0003 */
  label: string
}

export interface PrLinks {
  issue: (FoundIssue & { url: string | null }) | null
  items: ItemLink[]
  adrs: AdrLink[]
  project: { kind: string; url: string; name?: string | undefined } | null
  gap: Gap | null
}

const GITHUB_ISSUE = /^([^/\s]+\/[^/\s#]+)#(\d+)$/

function issueUrl(
  id: string,
  docs: RepoDocs | null,
  items: readonly Read<LinkedItem>[],
): string | null {
  const github = GITHUB_ISSUE.exec(id)
  if (github) return `https://github.com/${github[1]}/issues/${github[2]}`
  const rule = docs?.links.tracker?.issueUrl
  if (rule?.includes('{id}')) return rule.replace('{id}', id)
  return items.map(item => item.issue).find(url => url !== null && /^https:\/\//.test(url)) ?? null
}

function pageLink(docs: RepoDocs, key: string): PageLink {
  return { key, title: docs.links.pages[key]?.title ?? key, url: pageUrl(docs, key) }
}

/** The project or epic of a PRD: its own tracker link, else the one of its one-pager. */
function projectOf(docs: RepoDocs, prd: string): PrLinks['project'] {
  const page = docs.links.pages[prd]
  const onePager = page?.onePager ? docs.links.pages[page.onePager] : undefined
  const tracker = page?.tracker ?? onePager?.tracker ?? null
  return tracker && { kind: tracker.kind, url: tracker.url, name: tracker.name }
}

/**
 * The chips and the gap mark of a pull request. Null while the links of its repo are not read,
 * or when the read failed: then the row shows no chip.
 */
export function prLinks(
  pr: Pick<PullRequest, 'repo' | 'head' | 'title' | 'body'>,
  repo: RepoLinks | undefined,
  keys: Set<string>,
): PrLinks | null {
  if (repo === undefined || repo.state === 'error') return null
  const found = findIssue(pr, keys)
  if (repo.state === 'none') {
    const issue = found ? { ...found, url: issueUrl(found.id, null, []) } : null
    return { issue, items: [], adrs: [], project: null, gap: Gap.NoKnowledgeBase }
  }
  const { docs } = repo
  if (!found) return { issue: null, items: [], adrs: [], project: null, gap: Gap.NoIssue }

  const keysOfItems = (docs.links.issues[found.id] ?? []).filter(key => docs.links.items[key])
  const linked = keysOfItems.map(key => docs.links.items[key]!)
  const issue = { ...found, url: issueUrl(found.id, docs, linked) }
  if (keysOfItems.length === 0)
    return { issue, items: [], adrs: [], project: null, gap: Gap.NotInPlan }

  const items = keysOfItems.map((key, i): ItemLink => {
    const [prd = '', id = ''] = key.split('#')
    const item = linked[i]!
    return {
      key,
      id,
      title: item.title,
      reqs: [...item.reqs],
      decisions: [...item.decisions],
      url: pageUrl(docs, prd, id),
      prd: pageLink(docs, prd),
    }
  })
  const adrs = [...new Set(linked.flatMap(item => item.adrs))].map(key => ({
    ...pageLink(docs, key),
    label: `ADR-${/^adr\/(\d+)/.exec(key)?.[1] ?? key}`,
  }))
  return { issue, items, adrs, project: projectOf(docs, items[0]!.prd.key), gap: null }
}

export interface PlanLine {
  prd: PageLink
  items: { id: string; url: string | null }[]
  project: PrLinks['project']
}

const itemNumber = (id: string) => Number(/\d+$/.exec(id)?.[0] ?? 0)

/** The plan line of a stack: each PRD of its pull requests, with their work items in order. */
export function planLines(all: (PrLinks | null)[]): PlanLine[] {
  const lines = new Map<string, PlanLine>()
  for (const links of all) {
    for (const item of links?.items ?? []) {
      const line = lines.get(item.prd.key) ?? { prd: item.prd, items: [], project: links!.project }
      if (!line.items.some(i => i.id === item.id)) line.items.push({ id: item.id, url: item.url })
      lines.set(item.prd.key, line)
    }
  }
  for (const line of lines.values()) line.items.sort((a, b) => itemNumber(a.id) - itemNumber(b.id))
  return [...lines.values()]
}

/** The words that say where the issue ID is. */
export function sourceText(issue: FoundIssue): string {
  return issue.source === IssueSource.Description
    ? `${issue.source.text}: "${issue.quote}"`
    : issue.source.text
}

const link = (text: string, url: string | null) => (url ? `[${text}](${url})` : text)

const unique = (lists: readonly (readonly string[])[]) => [...new Set(lists.flat())]

/** The lines of the plan of a pull request: its work items, and what they cover. */
function planMarkdown({ items, adrs }: PrLinks): string[] {
  const lines = items.map(
    item =>
      `- Work item: ${link(`${item.id} ${item.title}`, item.url)} in the PRD ${link(item.prd.title, item.prd.url)}`,
  )
  const reqs = unique(items.map(item => item.reqs))
  if (reqs.length) lines.push(`- Covers: ${reqs.join(', ')}`)
  const decisions = unique(items.map(item => item.decisions))
  if (decisions.length) lines.push(`- Decisions: ${decisions.join(', ')}`)
  if (adrs.length)
    lines.push(`- ADRs: ${adrs.map(adr => link(`${adr.label} ${adr.title}`, adr.url)).join(', ')}`)
  return lines
}

/** The links of a pull request as Markdown: the Copy as Markdown button of the links dialog. */
export function linksMarkdown(
  pr: Pick<PullRequest, 'number' | 'title' | 'repo'>,
  links: PrLinks,
): string {
  const { issue, project, gap } = links
  const lines = [`### #${pr.number} ${pr.title}`, '']
  if (issue) lines.push(`- Issue: ${link(issue.id, issue.url)} (${sourceText(issue)})`)
  lines.push(...planMarkdown(links))
  if (project) lines.push(`- ${project.kind === 'epic' ? 'Epic' : 'Project'}: ${project.url}`)
  if (gap) lines.push(`- ${gap.label}`)
  lines.push('')
  return lines.join('\n')
}

/** A plan of a links file: a PRD with work items (Kiln Tracker FR-7). */
export interface LinkedPlan {
  /** prd/<folder> */
  key: string
  folder: string
  title: string
  /** The number of its work items. */
  items: number
  /** True when one item or more has an estimate: links.json version 2. */
  estimated: boolean
}

/**
 * One work item of a plan, as the story stick takes it (StickItem of @kiln/tracker). Plain data:
 * a Web Worker gets it.
 */
export interface PlanWorkItem {
  id: string
  title: string
  team: string | null
  state: string | null
  estimate: LinkedEstimate | null
  blockers: string[]
}

/** The plan and the ID of the key of a work item: prd/<folder>#WI-n. */
const splitKey = (key: string) => {
  const at = key.lastIndexOf('#')
  return at === -1 ? null : { plan: key.slice(0, at), id: key.slice(at + 1) }
}

/** The plans of a links file, in the order of their keys. */
export function plansOf(links: Read<LinksFile>): LinkedPlan[] {
  const plans = new Map<string, LinkedPlan>()
  for (const [key, item] of Object.entries(links.items)) {
    const parts = splitKey(key)
    if (parts === null || !parts.plan.startsWith('prd/')) continue
    const plan = plans.get(parts.plan) ?? {
      key: parts.plan,
      folder: parts.plan.slice('prd/'.length),
      title: links.pages[parts.plan]?.title ?? parts.plan,
      items: 0,
      estimated: false,
    }
    plan.items++
    plan.estimated ||= item.estimate !== null
    plans.set(parts.plan, plan)
  }
  return [...plans.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}

/** The work items of one plan, in the order of their numbers. */
export function workItemsOf(links: Read<LinksFile>, plan: string): PlanWorkItem[] {
  const items: PlanWorkItem[] = []
  for (const [key, item] of Object.entries(links.items)) {
    const parts = splitKey(key)
    if (parts?.plan !== plan) continue
    items.push({
      id: parts.id,
      title: item.title,
      team: item.team,
      state: item.state,
      estimate: item.estimate && { ...item.estimate },
      blockers: [...item.depends],
    })
  }
  return items.sort((a, b) => itemNumber(a.id) - itemNumber(b.id))
}

/** The Coder insights hint of the Polish tab (FR-24 of the ladders and insights PRD). */
export interface InsightHint {
  /** The ID of the group. */
  id: string
  title: string
  /** The count of the other pull requests in the evidence of the group. */
  others: number
  /** The insight pull request of the group (https), or null. */
  url: string | null
  text: string
}

/**
 * The hint of a pull request that is evidence of a Coder insights group, or null. links.json keeps
 * the evidence by pull request number, so the hint is for the pull request. A dismissed group gives
 * no hint: the owner decided it is not a problem.
 */
export function insightHint(links: Read<LinksFile>, number: number): InsightHint | null {
  for (const [id, group] of Object.entries(links.insights)) {
    if (group.state === 'dismissed' || !group.evidence.includes(number)) continue
    const others = new Set(group.evidence).size - 1
    const word = others === 1 ? 'pull request' : 'pull requests'
    return {
      id,
      title: group.title,
      others,
      url: group.pr,
      text: `Coder insights: this pull request is in a group that came back in ${others} other ${word}`,
    }
  }
  return null
}
