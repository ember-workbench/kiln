import { module, test } from 'qunit'
import { readOperateAnswer } from '@kiln/flags/operate'
import { OPERATE_NOW, operateAnswer } from '@kiln/host'
import {
  auditText,
  eyebrow,
  issueOfFlag,
  levelWord,
  percent,
  providerLabel,
  readOnlyNote,
  rolloutOf,
  sourceDetail,
  sourceName,
  sourceWord,
  stateWord,
  whoGetsIt,
} from 'kiln/components/operate/text'

const running = () => readOperateAnswer(operateAnswer())
const flag = (key: string, answer = running()) => answer.flags.find(f => f.key === key)!

// The words of Operate (Kiln Tracker FR-3, WI-6), as the Operate design board has them.
module('Unit | the words of Operate (Tracker WI-6)', function () {
  test('says a share as a percent', function (assert) {
    assert.deepEqual([0, 0.05, 0.125, 0.25, 1].map(percent), ['0%', '5%', '12.5%', '25%', '100%'])
  })

  test('says the source of each flag', function (assert) {
    assert.strictEqual(sourceWord(flag('driver.playwright')), 'Benchdog')
    assert.strictEqual(sourceWord(flag('flag:checkout.v2')), 'Waffle · read only')
  })

  test('says who gets each flag and its state', function (assert) {
    const rows = running().flags.map(f => [f.key, whoGetsIt(f), stateWord(f)])
    assert.deepEqual(rows, [
      ['driver.playwright', '25% of actors', 'Rolling out'],
      ['runner.split', '100% of actors', 'Live'],
      ['driver.webkit', 'The group owners', 'On'],
      ['fixtures.v2', 'Nobody', 'Off'],
      ['reporter.html', 'Each actor', 'Stale'],
      ['flag:checkout.v2', '25% of users', 'On for 25%'],
      ['switch:maintenance', 'Nobody', 'Off'],
      ['sample:log.sample', '12.5% of requests', 'Sample 12.5%'],
    ])
    const halted = readOperateAnswer(operateAnswer({ scenario: 'halted' }))
    assert.deepEqual(
      [whoGetsIt(flag('driver.playwright', halted)), stateWord(flag('driver.playwright', halted))],
      ['0%: rolled back', 'Halted'],
    )
  })

  test('counts the flags of each source in the summary line, with the environment', function (assert) {
    assert.strictEqual(
      eyebrow(running()),
      'BENCHDOG · 5 FLAGS · 1 ROLLOUT · WAFFLE · 3 FLAGS, READ ONLY · YOU SEE PRODUCTION',
    )
    // The board has one Waffle flag.
    const board = readOperateAnswer(operateAnswer({ waffle: 'one' }))
    assert.strictEqual(
      eyebrow(board),
      'BENCHDOG · 5 FLAGS · 1 ROLLOUT · WAFFLE · 1 FLAG, READ ONLY · YOU SEE PRODUCTION',
    )
  })

  test('names the source of a flag, and what a read-only flag says in the inspector', function (assert) {
    assert.strictEqual(sourceName(flag('flag:checkout.v2')), 'Waffle')
    assert.strictEqual(providerLabel(flag('flag:checkout.v2')), 'Django admin')
    assert.strictEqual(
      readOnlyNote(flag('flag:checkout.v2')),
      'Waffle keeps no history. Kiln polls it every 5 minutes. Change this flag in the Django admin.',
    )
  })

  test('gives the issue of a flag: the open issue with the largest median, the newest on a tie', function (assert) {
    const issue = (key: string, state: string, median: number | null, flag = 'a.b') => ({
      key,
      title: `Title of ${key}`,
      flag,
      state,
      estimate: { median },
    })
    const finished = new Set(['live'])
    const issues = [
      issue('HAR-60', 'review', 3),
      issue('HAR-61', 'review', 5),
      issue('HAR-62', 'review', 5),
      issue('HAR-55', 'live', 8),
      issue('HAR-70', 'review', 9, 'other'),
    ]
    assert.strictEqual(issueOfFlag(issues, finished, 'a.b'), 'HAR-62 Title of HAR-62')
    // With no open issue: the newest issue of the flag.
    assert.strictEqual(
      issueOfFlag([issue('HAR-50', 'live', 2), issue('HAR-55', 'live', 8)], finished, 'a.b'),
      'HAR-55 Title of HAR-55',
    )
    assert.strictEqual(issueOfFlag(issues, finished, 'none.here'), '')
  })

  test('says each entry of the audit log as a change of the share', function (assert) {
    assert.deepEqual(running().audit.map(auditText), [
      'driver.playwright 5% → 25%',
      'fixtures.v2: off',
      'driver.webkit: off, for named groups or actors',
      'runner.split 50% → 100%',
    ])
  })

  test('gives the steps of the rollout that runs now', function (assert) {
    const rollout = rolloutOf(running())!
    assert.strictEqual(rollout.flag.key, 'driver.playwright')
    assert.deepEqual(
      rollout.chain.map(step => [step.label, step.state]),
      [
        ['5%', 'done'],
        ['25%', 'now'],
        ['50%', 'next'],
        ['100%', 'next'],
      ],
    )
    assert.strictEqual(rollout.next, 50)
    assert.strictEqual(rollout.label, 'The rollout is at 25% of 5%, 25%, 50%, then 100%.')
  })

  test('gives the step where a rollout halted', function (assert) {
    const rollout = rolloutOf(readOperateAnswer(operateAnswer({ scenario: 'halted' })))!
    assert.true(rollout.halted)
    assert.deepEqual(
      rollout.chain.map(step => [step.label, step.state]),
      [
        ['5%', 'done'],
        ['Halted at 25%', 'halted'],
        ['50%', 'skipped'],
        ['100%', 'skipped'],
      ],
    )
    assert.strictEqual(rollout.label, 'The rollout halted at 25%.')
  })

  test('has no rollout when no Benchdog flag rolls out', function (assert) {
    assert.strictEqual(rolloutOf(readOperateAnswer(operateAnswer({ environment: 'beta' }))), null)
  })

  test('says the level and the state of each flag source', function (assert) {
    const sources = running().sources
    assert.deepEqual(sources.map(levelWord), ['Control', 'Read only', 'No flag'])
    assert.deepEqual(
      sources.map(source => sourceDetail(source, OPERATE_NOW)),
      [
        'Step, halt and start again. Reports halts.',
        'By a read-only database role, polled every 5 minutes, last poll 2 min ago',
        'Used for features with no flag. Live is the first good production deployment after the merge.',
      ],
    )
  })
})
