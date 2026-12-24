import { describe, expect, it } from 'vitest'
import {
  CycleStage,
  PREDICT_MIN_FEATURES,
  backtest,
  featureCycle,
  nearest,
  predictFeature,
  signalsOf,
  type Prediction,
} from '@kiln/tracker'
import { currentOf, cycles, dayAt, history, type CurrentName } from './features.ts'

const options = cycles.options
const expected = cycles.expected
const ready = (prediction: Prediction) => {
  if (!prediction.ready) throw new Error('The prediction is not ready')
  return prediction
}
const predict = (name: CurrentName) => ready(predictFeature(currentOf(name), history, options))

describe('the signals of a feature (Kiln Tracker FR-33)', () => {
  it('sums the likely days, and gives the spread, the issues and the teams', () => {
    const signals = signalsOf(
      [
        { estimate: { min: 2, median: 3, max: 5 }, team: 'Kiln' },
        { estimate: { min: 3, median: 5, max: 13 }, team: 'Lattice' },
      ],
      { guards: 2, approval: true, halts: 1 },
    )

    expect(signals).toEqual({
      likelyDays: 8,
      spread: 18 / 5,
      issues: 2,
      teams: 2,
      guards: 2,
      approval: true,
      halts: 1,
    })
  })

  it('gives a feature with no issue 0 likely days and a spread of 1', () => {
    expect(signalsOf([])).toEqual({
      likelyDays: 0,
      spread: 1,
      issues: 0,
      teams: 0,
      guards: 0,
      approval: false,
      halts: 0,
    })
  })
})

describe('the features that are most like a feature (FR-34)', () => {
  it('finds a past feature first, at a distance of 0, from its own signals', () => {
    const past = history[17]!
    const found = nearest(past.signals, history, 10, true)

    expect(found[0]?.feature.flag).toBe(past.flag)
    expect(found[0]?.distance).toBe(0)
    expect(found).toHaveLength(10)
  })

  it('gives the neighbours of the vectors', () => {
    for (const name of ['planned', 'rolloutHalted'] as const)
      expect(predict(name).neighbours.map(neighbour => neighbour.flag)).toEqual(
        expected[name].neighbours,
      )
  })
})

describe('the prediction of a feature (FR-34 and FR-35)', () => {
  for (const { name } of cycles.current as { name: CurrentName }[]) {
    it(`gives the days to Live of the vector "${name}"`, () => {
      const prediction = predict(name)
      const want = expected[name]

      expect(prediction.days.p10).toBeCloseTo(want.p10, 9)
      expect(prediction.days.p50).toBeCloseTo(want.p50, 9)
      expect(prediction.days.p90).toBeCloseTo(want.p90, 9)
    })
  }

  it('needs 10 Live features in the team', () => {
    expect(PREDICT_MIN_FEATURES).toBe(10)
    expect(predictFeature(currentOf('planned'), history.slice(0, 9), options)).toEqual({
      ready: false,
      live: 9,
      need: 10,
    })
  })

  it('gives the days to Live of each run in order, for the chart of the runs', () => {
    const { runs, days } = predict('rollout')
    expect(runs).toHaveLength(options.runs)
    expect([...runs].sort((a, b) => a - b)).toEqual(runs)
    expect(runs[0]).toBeLessThanOrEqual(days.p10)
    expect(runs.at(-1)).toBeGreaterThanOrEqual(days.p90)
  })

  it('gives the same numbers for the same seed', () => {
    expect(predict('rollout')).toEqual(predict('rollout'))
  })

  it('gives less time when less work is left', () => {
    expect(predict('building').days.p50).toBeLessThan(predict('planned').days.p50)
    expect(predict('waiting').days.p50).toBeLessThan(predict('building').days.p50)
  })

  it('gives more time to a rollout with a halt', () => {
    const clean = predict('rollout')
    const halted = predict('rolloutHalted')

    expect(halted.stage).toBe(CycleStage.Rollout)
    expect(halted.days.p50).toBeGreaterThan(clean.days.p50)
    expect(halted.stages.rollout.p50).toBeGreaterThan(clean.stages.rollout.p50)
  })

  it('does not use the halts before the rollout starts', () => {
    const planned = currentOf('planned')
    const withHalt = { ...planned, signals: { ...planned.signals, halts: 3 } }

    expect(ready(predictFeature(withHalt, history, options)).days).toEqual(predict('planned').days)
  })

  it('draws the rest of a stage only from features that took longer than the time so far', () => {
    const waiting = currentOf('waiting')
    const late = ready(predictFeature({ ...waiting, now: dayAt(158 + 3) }, history, options))

    expect(late.stages.wait.p10).toBeGreaterThanOrEqual(0)
    expect(late.beyond).toBe(false)

    const never = ready(predictFeature({ ...waiting, now: dayAt(158 + 100) }, history, options))

    expect(never.beyond).toBe(true)
    expect(never.stages.wait).toEqual({ p10: 0, p50: 0, p90: 0 })
  })

  it('says that no past feature took as long, and gives the stage no more time', () => {
    const current = currentOf('rolloutHalted')
    const now = (current.cycle.stageAt ?? 0) + 10_000 * 86_400_000
    const prediction = predictFeature({ ...current, now }, history)

    expect(prediction.ready && prediction.beyond).toBe(true)
    expect(prediction.ready && prediction.stages.rollout).toEqual({ p10: 0, p50: 0, p90: 0 })
    expect(prediction.ready && prediction.stages.bake.p50).toBeGreaterThan(0)
  })

  it('draws a build of 0 from a past feature with no likely days', () => {
    const empty = history.map(past => ({
      ...past,
      signals: { ...past.signals, likelyDays: 0 },
    }))
    const prediction = predictFeature(currentOf('planned'), empty, { neighbours: 3, runs: 50 })

    expect(prediction.ready && prediction.stages.build).toEqual({ p10: 0, p50: 0, p90: 0 })
    expect(prediction.ready && prediction.neighbours).toHaveLength(3)
    expect(prediction.ready && prediction.runs).toHaveLength(50)
  })

  it('gives 0 days to a Live feature', () => {
    const rollout = currentOf('rollout')
    const live = { ...rollout, cycle: featureCycle([]), now: rollout.now }
    live.cycle = { ...live.cycle, stage: CycleStage.Live, stageAt: rollout.now }

    expect(ready(predictFeature(live, history, options)).days).toEqual({ p10: 0, p50: 0, p90: 0 })
  })
})

describe('the check of the predictions (FR-35)', () => {
  it('predicts each past feature from the features that were Live before it started', () => {
    const tally = backtest(history, options)

    expect(tally).toEqual(cycles.expected.backtest)
    expect(tally.count).toBeGreaterThan(20)
  })

  it('counts nothing when no feature has enough features before it', () => {
    expect(backtest(history.slice(0, 5))).toEqual({ count: 0, inside: 0, rate: 0 })
  })
})
