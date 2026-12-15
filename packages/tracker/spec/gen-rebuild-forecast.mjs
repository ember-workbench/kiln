// Writes the forecast days of each case of spec/vectors/rebuild-plan.json from the engine, after a
// change to the forecast model (time-estimates plan, 2026-12-14):
// node packages/tracker/spec/gen-rebuild-forecast.mjs (Node 24: it imports the TypeScript source)
import { readFileSync, writeFileSync } from 'node:fs'
import { forecast, PlaceMode, StateCategory } from '../src/index.ts'

const file = new URL('./vectors/rebuild-plan.json', import.meta.url)
const vectors = JSON.parse(readFileSync(file, 'utf8'))

for (const vector of vectors.cases) {
  if (!vector.forecastDays) continue
  const change = vector.change
  const items = vectors.items.map(item => ({
    id: item.id,
    team: item.team,
    state: StateCategory.valueFor(item.state),
    estimate: change.withoutEstimate?.includes(item.id) ? null : item.estimate,
    blockers: [
      ...item.blockers,
      ...(change.addBlocker?.[0] === item.id ? [change.addBlocker[1]] : []),
    ],
  }))
  const result = forecast(items, vectors.history, {
    mode: PlaceMode.valueFor(vector.options.mode),
    lanes: vector.options.lanes,
    defaultEstimate: vectors.default,
  })
  if (!result.ready) throw new Error(`no forecast for ${vector.name}`)
  vector.forecastDays = result.days
}
writeFileSync(file, `${JSON.stringify(vectors, null, 2)}\n`)
