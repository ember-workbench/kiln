// Makes the history of 40 Live features of spec/vectors/feature-cycles.json, with a seed:
// node packages/tracker/spec/gen-feature-cycles.mjs history.json
// The vector file adds the new feature and the expected numbers of the engine to this history.
// The numbers are made up, with the shape of a real team: a feature with more likely days and more
// teams builds longer, an approval waits longer, and a halt adds days to the rollout.
import { writeFileSync } from 'node:fs'

function mulberry32(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const random = mulberry32(2026)
const r2 = v => Math.round(v * 100) / 100
const logn = (median, spread) => {
  const u = Math.max(1e-9, random()),
    v = random()
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  return median * Math.exp(z * spread)
}
const SCALE = [1, 2, 3, 5, 8, 13, 21]
const TEAMS = ['Kiln', 'Lattice', 'Benchdog', 'Dovetail']
const NAMES = [
  'story-stick',
  'issue-panel',
  'board',
  'palette',
  'search',
  'cycles',
  'inbox',
  'triage',
  'views',
  'sheet',
  'import',
  'export',
  'presence',
  'versions',
  'forecast',
  'insights',
  'swimlanes',
  'templates',
  'rules',
  'webhooks',
  'labels',
  'projects',
  'milestones',
  'initiatives',
  'subscriptions',
  'attachments',
  'agents',
  'linear',
  'jira',
  'operate',
  'guards',
  'metrics',
  'health',
  'roles',
  'custom-fields',
  'issue-types',
  'keys',
  'relations',
  'comments',
  'activity',
]

const features = []
let start = 0
for (let i = 0; i < 40; i++) {
  const flag = `tracker.${NAMES[i]}`
  const count = 1 + Math.floor(random() * 5)
  const teams = random() < 0.3 ? 2 : 1
  const issues = []
  for (let k = 0; k < count; k++) {
    const m = 1 + Math.floor(random() * 4)
    issues.push({
      key: `KLN-${100 + i * 10 + k}`,
      team: k === 0 || teams === 1 ? 'Kiln' : TEAMS[1 + (i % 3)],
      estimate: {
        min: SCALE[m - 1],
        median: SCALE[m],
        max: SCALE[Math.min(6, m + 1 + Math.floor(random() * 2))],
      },
    })
  }
  const points = issues.reduce((sum, issue) => sum + issue.estimate.median, 0)
  const guards = Math.floor(random() * 3)
  const approval = random() < 0.25
  const events = []
  // Build: each issue starts in order and merges; the feature builds for about 0.55 days a point.
  const build = logn(0.55 * points * (teams === 2 ? 1.5 : 1), 0.35)
  issues.forEach((issue, k) => {
    const s = start + (build * k) / (count + 1)
    const m = start + build * (k === count - 1 ? 1 : (k + 1) / (count + 0.5))
    events.push({ kind: 'started', day: r2(s), issue: issue.key })
    events.push({ kind: 'review', day: r2(Math.max(s, m - logn(0.6, 0.4))), issue: issue.key })
    events.push({ kind: 'merged', day: r2(m), issue: issue.key })
  })
  let t = start + build + logn(approval ? 2.2 : 0.4, 0.5)
  // Rollout: 5%, 25%, then 100%. A halt is more likely with more days and fewer guards.
  const haltChance = Math.min(0.6, 0.08 + points / 60 - guards * 0.05)
  let halted = false
  for (const exposure of [0.05, 0.25, 1]) {
    events.push({ kind: 'step', day: r2(t), exposure })
    t += logn(0.8, 0.35)
    if (!halted && exposure < 1 && random() < haltChance) {
      halted = true
      events.push({ kind: 'halted', day: r2(t), exposure: 0 })
      t += logn(1.5, 0.4)
      events.push({ kind: 'merged', day: r2(t), issue: issues[count - 1].key })
      t += logn(1.2, 0.4)
      events.push({ kind: 'step', day: r2(t), exposure })
      t += logn(1, 0.35)
    }
  }
  // The last step reached 100% before the loop ended; Live comes after the bake of one day or more.
  const full = events.filter(e => e.kind === 'step' && e.exposure === 1).at(-1).day
  const live = full + 1 + Math.abs(logn(0.15, 0.6))
  events.push({ kind: 'completed', day: r2(live) })
  if (i < 30) events.push({ kind: 'removed', day: r2(live + logn(12, 0.5)) })
  features.push({ flag, issues, guards, approval, events })
  start += 2 + random() * 3
}
writeFileSync(process.argv[2], JSON.stringify({ features }, null, 1))
console.log('features', features.length, 'last start', r2(start))
