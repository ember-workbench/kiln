// The words of the feature cycles (Kiln Tracker WI-32), from the answer of GET /cycles. The
// server gives the numbers; this file only says them, in the words of the InsightsCycles board.
import { FlagSourceKind } from '@kiln/flags/operate'
import type { CurrentWire, CycleRow, CyclesAnswer, DayRange } from '@kiln/flags/cycles'
import { CycleStage, PREDICT_MIN_FEATURES, describeDuration } from '@kiln/tracker'

/** A number with at most one decimal: 2.4, 5, 0.5. */
export const tenth = (n: number): string => String(Math.round(n * 10) / 10)

const plural = (n: number, one: string, many = `${one}s`) =>
  `${tenth(n)} ${Math.round(n * 10) === 10 ? one : many}`

/** "1 day", "2.4 days". */
export const dayWord = (n: number): string => plural(n, 'day')

/** "0.5 to 4 days", or "1 day" when the range is one number. */
export const rangeWord = (range: DayRange): string =>
  tenth(range.p10) === tenth(range.p90)
    ? dayWord(range.p50)
    : `${tenth(range.p10)} to ${tenth(range.p90)} days`

const percent = (share: number) => `${Math.round(share * 100)}%`

/** The word of a source, as the chips of the board say it. */
export function sourceWord(source: string): string {
  if (source === FlagSourceKind.Deployments.value) return 'GitHub · no flag'
  return FlagSourceKind.valueFor(source)?.word ?? source
}

/** The words of several sources: "Waffle and GitHub deployments". */
function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

export interface Metric {
  label: string
  value: string
  detail: string
}

/** The four delivery metrics of FR-36. */
export function metricsOf(answer: CyclesAnswer): Metric[] {
  const { metrics, weeks } = answer
  return [
    {
      label: 'LIVE FEATURES',
      value: `${tenth(metrics.perWeek)} each week`,
      detail: `${plural(metrics.live, 'feature')} in ${plural(weeks, 'week')}`,
    },
    {
      label: 'MERGE TO LIVE',
      value: metrics.ship ? dayWord(metrics.ship.p50) : 'No Live feature',
      detail: metrics.ship ? `${rangeWord(metrics.ship)}, P10 to P90` : '',
    },
    {
      label: 'ROLLOUTS WITH A HALT',
      value: percent(metrics.haltRate),
      detail: `${metrics.halted} of ${metrics.rollouts} rollouts had a halt or a kill.`,
    },
    {
      label: 'TIME TO RESTORE',
      value: metrics.restore ? dayWord(metrics.restore.p50) : 'No halt',
      detail: 'from a halt to the next step',
    },
  ]
}

/** Where the halts come from: "Halts from 26 of 31 Live features. Waffle ... no halts." */
export function coverageOf(answer: CyclesAnswer): string {
  const { features, withHalts, silent } = answer.coverage
  const words = silent.map(kind => FlagSourceKind.valueFor(kind)?.word ?? kind)
  const tail = words.length === 0 ? '' : ` ${listWords(words)} report no halts.`
  return `Halts from ${withHalts} of ${features} Live features.${tail}`
}

export interface StageChip {
  text: string
  /** done, now, halted or next. */
  state: string
}

/** The stages of the feature now, as the chips of the board. */
export function stagesOf(current: CurrentWire): StageChip[] {
  const stage = CycleStage.valueFor(current.stage) ?? CycleStage.Planned
  const so = (name: string) => `${name} ${dayWord(current.elapsed)} so far`
  const chip = (at: CycleStage, name: string, days: number | null, next: string): StageChip =>
    stage.order > at.order
      ? { text: `${name} ${dayWord(days ?? 0)}`, state: 'done' }
      : stage === at
        ? { text: so(name), state: 'now' }
        : { text: next, state: 'next' }
  const pct = percent(current.exposure)
  const rollout: StageChip =
    stage === CycleStage.Rollout
      ? current.halted
        ? {
            text: current.killed ? `Killed at ${pct}` : `Halted at ${pct} by a guard`,
            state: 'halted',
          }
        : { text: `Rollout ${pct}, ${dayWord(current.elapsed)} so far`, state: 'now' }
      : chip(CycleStage.Rollout, 'Rollout', current.row.rollout, 'Rollout')
  return [
    chip(CycleStage.Build, 'Build', current.row.build, 'Build'),
    chip(CycleStage.Wait, 'Wait', current.row.wait, 'Wait'),
    rollout,
    chip(CycleStage.Bake, 'Bake', current.row.bake, 'Bake 24 h'),
    { text: 'Live', state: 'next' },
  ]
}

/** The signals of the feature now (FR-33), in the words of the board. */
export function signalsOf(current: CurrentWire): string[] {
  const s = current.signals
  return [
    `${plural(s.likelyDays, 'likely day')}`,
    `${plural(s.issues, 'issue')}`,
    `${plural(s.teams, 'team')}`,
    `spread ${tenth(s.min)} to ${tenth(s.max)}`,
    `${plural(s.guards, 'guard')}`,
    s.approval ? 'approval' : 'no approval',
    `halts ${s.halts}`,
  ]
}

/** "Live in 3 to 8 days, most likely 5", or why there is no prediction. */
export function headlineOf(answer: CyclesAnswer, current: CurrentWire): string {
  const { prediction } = current
  if (!prediction.ready || !prediction.days)
    return `A prediction needs ${prediction.need} Live features. ${answer.team} has ${prediction.live}.`
  const d = describeDuration(prediction.days)
  return `Live in ${d.min} to ${d.max} ${d.unit.value}, most likely ${d.median}`
}

const runsWord = (n: number) => n.toLocaleString('en-US')

/** The words of FR-35 when no similar feature took as long in the stage now. */
function beyondWord(stage: CycleStage): string {
  const took = stage === CycleStage.Wait ? 'waited as long' : `took as long in its ${stage.value}`
  return `No similar feature ${took}, so Kiln adds no days for the ${stage.value}.`
}

/** The words of a rollout that a guard halted or a person killed. */
function haltNote(answer: CyclesAnswer, current: CurrentWire): string {
  const restore = answer.metrics.restore
  const took = restore
    ? ` Halted features of ${answer.team} took ${dayWord(restore.p50)} to restore.`
    : ''
  const who = current.killed ? 'A person killed' : 'A guard halted'
  return `${who} the rollout at ${percent(current.exposure)}.${took} Kiln now compares the halts too.`
}

/** The range of a stage that is not over, such as "Bake: 1 day.", or no words. */
function stageRange(at: CycleStage, name: string, stage: CycleStage, range: DayRange | null) {
  if (!range || stage.order > at.order) return []
  return [`${name}: ${rangeWord(range)}${stage === at ? ' left' : ''}.`]
}

/** The text under the prediction. */
export function noteOf(answer: CyclesAnswer, current: CurrentWire): string {
  const { prediction } = current
  if (!prediction.ready) return ''
  if (current.halted) return haltNote(answer, current)
  const stage = CycleStage.valueFor(current.stage) ?? CycleStage.Planned
  return [
    ...stageRange(CycleStage.Rollout, 'Rollout', stage, prediction.rollout),
    ...stageRange(CycleStage.Bake, 'Bake', stage, prediction.bake),
    `From ${runsWord(prediction.runs)} runs over the ${prediction.neighbours.length} Live features most like it.`,
    ...(prediction.beyond ? [beyondWord(stage)] : []),
  ].join(' ')
}

export interface RunBar {
  label: string
  title: string
  /** The height of the bar in % of the highest bar. */
  height: number
  /** median, range or outside. */
  part: string
}

/** The bars of the chart of the runs. */
export function runBarsOf(current: CurrentWire): RunBar[] {
  const { histogram, days } = current.prediction
  if (!histogram || !days) return []
  const { width, counts } = histogram
  const max = Math.max(1, ...counts)
  const bar = (value: number) => Math.max(1, Math.ceil(value / width))
  const [low, mid, high] = [bar(days.p10), bar(days.p50), bar(days.p90)]
  return counts.map((count, index) => {
    const n = index + 1
    const last = n === counts.length
    const label = `${n * width}${last ? '+' : ''}`
    return {
      label,
      title: `${last ? `${n * width} or more` : n * width} days: ${count} runs`,
      height: count === 0 ? 0 : Math.max(2, (count / max) * 100),
      part: n === mid ? 'median' : n >= low && n <= high ? 'range' : 'outside',
    }
  })
}

/** The summary of the chart of the runs. */
export function runsSummaryOf(current: CurrentWire): string {
  const { days, runs } = current.prediction
  if (!days) return ''
  const day = (n: number) => `${Math.round(n)} days`
  return `Days to Live in ${runsWord(runs)} runs: P10 ${day(days.p10)}, median ${day(days.p50)}, P90 ${day(days.p90)}.`
}

/** The check of the predictions (FR-35). */
export function checkOf(answer: CyclesAnswer): string {
  const { count, inside, rate } = answer.check
  if (count === 0)
    return `The check starts when ${answer.team} has more than ${PREDICT_MIN_FEATURES} Live features. Kiln predicts each past feature from the features that were Live before it.`
  return `${inside} of ${count} features went Live inside the range of their first prediction: ${percent(rate)}. The target is 80%.`
}

/** The note over the table of the features most like the feature now. */
export function likeNoteOf(rows: readonly CycleRow[]): string {
  const halted = rows.filter(row => (row.halts ?? 0) > 0).length
  const silent = new Map<string, number>()
  for (const row of rows)
    if (row.halts === null) silent.set(row.source, (silent.get(row.source) ?? 0) + 1)
  const parts = [`${halted} of these ${rows.length} features halted in their rollout.`]
  for (const [source, n] of silent)
    parts.push(
      `${n} ${source === FlagSourceKind.Deployments.value ? 'have no flag' : `use ${sourceWord(source)}`}, so Kiln has no halts for them.`,
    )
  return parts.join(' ')
}

/** The summary of the chart of the cycles. */
export function chartSummaryOf(answer: CyclesAnswer): string {
  const rows = answer.cycles
  const bySource = new Map<string, number>()
  for (const row of rows) bySource.set(row.source, (bySource.get(row.source) ?? 0) + 1)
  const uses = [...bySource].map(([source, n]) =>
    source === FlagSourceKind.Deployments.value
      ? `${n} have no flag`
      : `${n} use ${FlagSourceKind.valueFor(source)?.word ?? source}`,
  )
  const rollouts = rows.filter(row => row.source !== FlagSourceKind.Deployments.value)
  const halted = rollouts.filter(row => (row.halts ?? 0) > 0).length
  const longest = [...rows].sort((a, b) => (b.total ?? 0) - (a.total ?? 0))[0]
  const parts = [
    `The cycles of the last ${rows.length} Live features of ${answer.team} in days: build, wait, rollout and bake, with the steps of each rollout.`,
  ]
  if (uses.length > 0) parts.push(`${listWords(uses)}.`)
  if (rollouts.length > 0) parts.push(`${halted} of the ${rollouts.length} rollouts had a halt.`)
  if (longest?.total != null)
    parts.push(`The longest cycle is ${longest.flag} at ${dayWord(longest.total)}.`)
  return parts.join(' ')
}

/** A segment or a mark of the chart of the cycles, with its place in % of the axis. */
export interface ChartPart {
  kind: string
  left: number
  width: number
}

/** The axis of the chart: a multiple of 5 days over the longest cycle. */
export const axisOf = (rows: readonly CycleRow[]): number =>
  Math.max(5, Math.ceil(Math.max(0, ...rows.map(row => row.total ?? 0)) / 5) * 5)

/** The segments, steps, halts and deploy dot of one cycle on an axis of `axis` days. */
export function partsOf(row: CycleRow, axis: number): ChartPart[] {
  const pct = (days: number) => (days / axis) * 100
  const parts: ChartPart[] = []
  let at = 0
  for (const kind of ['build', 'wait', 'rollout', 'bake'] as const) {
    const days = row[kind] ?? 0
    if (days > 0) parts.push({ kind, left: pct(at), width: pct(days) })
    at += days
  }
  for (const step of row.steps) parts.push({ kind: 'step', left: pct(step), width: 0 })
  for (const halt of row.haltsAt) parts.push({ kind: 'halt', left: pct(halt), width: 0 })
  if (row.source === FlagSourceKind.Deployments.value)
    parts.push({ kind: 'deploy', left: pct(row.total ?? at), width: 0 })
  return parts
}

/** The words of the newest feature with no flag, or null. */
export function noFlagOf(answer: CyclesAnswer): { flag: string; stages: string[] } | null {
  const row = answer.cycles.find(r => r.source === FlagSourceKind.Deployments.value)
  if (!row) return null
  return {
    flag: row.flag,
    stages: [
      `Build ${dayWord(row.build ?? 0)}`,
      `Wait ${dayWord(row.wait ?? 0)}`,
      'Live at the deploy',
    ],
  }
}

/** The note under the check: the features with too little history. */
export const checkNote = (): string =>
  `Kiln predicts each past feature at its start, from the features that were Live before it. The first ${PREDICT_MIN_FEATURES - 1} features had too little history.`
