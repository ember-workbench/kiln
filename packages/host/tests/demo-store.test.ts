// The demo store of the site demo (three-pane plan TP-9): the writes of the demo change the
// recorded answers until a reload.
import { describe, expect, it } from 'vitest'
import { DemoStore, OPERATE_NOW, kilnStack3Nodes, operateAnswer, stack12Nodes } from '@kiln/host'

const positions = (nodes: ReturnType<typeof stack12Nodes>) =>
  nodes.map(n => [n.number, n.stackEntry?.position, n.stack?.size, n.baseRefName])

describe('DemoStore: merge', () => {
  it('drops a merged pull request from the list, and the stack closes the gap', () => {
    const store = new DemoStore()
    store.merge('joegaudet/ember-lattice', 224)
    const nodes = store.list([...stack12Nodes(), ...kilnStack3Nodes()])
    expect(
      positions(nodes.filter(n => n.repository.nameWithOwner === 'joegaudet/ember-lattice')),
    ).toEqual([
      [231, 3, 3, 'virtual/measure'],
      [229, 2, 3, 'virtual/port-tests'],
      [226, 1, 3, 'main'],
    ])
    // The other stacks do not change.
    expect(positions(nodes.filter(n => n.repository.nameWithOwner === 'joegaudet/kiln'))).toEqual(
      positions(kilnStack3Nodes()),
    )
    expect(store.isMerged('joegaudet/ember-lattice', 224)).toBe(true)
    expect(store.isMerged('joegaudet/kiln', 224)).toBe(false)
  })

  it('merges a pull request in the middle of a stack: the next one gets its base', () => {
    const store = new DemoStore()
    store.merge('joegaudet/ember-lattice', 226)
    const nodes = store.list(stack12Nodes())
    expect(nodes.find(n => n.number === 229)?.baseRefName).toBe('virtual/package')
  })
})

describe('DemoStore: Operate', () => {
  const store = () =>
    new DemoStore({ operate: env => operateAnswer({ waffle: 'one', environment: env }) })
  const playwright = (answer: Record<string, unknown>) =>
    (answer['flags'] as { key: string; exposure: number; status: string }[]).find(
      flag => flag.key === 'driver.playwright',
    )
  const audit = (answer: Record<string, unknown>) =>
    answer['audit'] as { action: string; reason: string; before: number; after: number }[]

  it('steps the rollout to 50%, then 100%, with an audit entry for each step', () => {
    const demo = store()
    const step = demo.control('production', 'driver.playwright', 'step')
    expect(step.status).toBe(200)
    expect(playwright(step.body as Record<string, unknown>)).toMatchObject({
      exposure: 0.5,
      status: 'rolling-out',
    })
    expect(audit(step.body as Record<string, unknown>)[0]).toMatchObject({
      action: 'flag.update',
      reason: 'joegaudet stepped driver.playwright to 50% in Kiln',
      before: 0.25,
      after: 0.5,
    })
    demo.control('production', 'driver.playwright', 'step')
    const answer = demo.answer('production')
    expect(playwright(answer)).toMatchObject({ exposure: 1, status: 'live' })
    expect(audit(answer).length).toBe(audit(operateAnswer({ waffle: 'one' })).length + 2)
    // A rollout at 100% has no next step, as the server answers.
    expect(demo.control('production', 'driver.playwright', 'step')).toEqual({
      status: 409,
      body: { error: 'The rollout of driver.playwright is at 100%' },
    })
  })

  it('halts a rollout and starts it again at 5%, with an audit entry for each', () => {
    const demo = store()
    demo.control('production', 'driver.playwright', 'halt')
    expect(playwright(demo.answer('production'))).toMatchObject({ exposure: 0, status: 'halted' })
    expect(audit(demo.answer('production'))[0]).toMatchObject({
      action: 'flag.kill',
      reason: 'joegaudet halted driver.playwright in Kiln',
    })
    demo.control('production', 'driver.playwright', 'restart')
    expect(playwright(demo.answer('production'))).toMatchObject({
      exposure: 0.05,
      status: 'rolling-out',
    })
    expect(audit(demo.answer('production'))[0]!.reason).toBe(
      'joegaudet started driver.playwright again at 5% in Kiln',
    )
    // Each environment has its own flags.
    expect(playwright(demo.answer('beta'))).toMatchObject({ exposure: 1, status: 'on' })
  })

  it('answers 404 for a flag that the environment does not have', () => {
    expect(store().control('production', 'nope', 'step').status).toBe(404)
  })

  it('gives the audit entries the time of the Operate answer, newest first', () => {
    const demo = store()
    demo.control('production', 'driver.playwright', 'step')
    demo.control('production', 'driver.playwright', 'halt')
    const [last, first] = audit(demo.answer('production')) as unknown as { at: string }[]
    expect(Date.parse(last!.at)).toBeGreaterThan(Date.parse(first!.at))
    expect(Date.parse(first!.at)).toBeGreaterThanOrEqual(OPERATE_NOW)
  })
})

describe('DemoStore: the team livery', () => {
  it('has no livery until a save, then gives the saved livery', () => {
    const demo = new DemoStore()
    expect(demo.livery('GET', undefined).status).toBe(404)
    expect(demo.livery('PUT', { name: 'Acme', accent: '#2f5bd3' })).toEqual({
      status: 200,
      body: { name: 'Acme', accent: '#2f5bd3' },
    })
    expect(demo.livery('GET', undefined)).toEqual({
      status: 200,
      body: { name: 'Acme', accent: '#2f5bd3' },
    })
  })
})

describe('DemoStore: Connections', () => {
  it('lists the two installs of the demo, and drops a removed one until a reload', () => {
    const demo = new DemoStore()
    const logins = () =>
      (demo.installations()['installations'] as { account: { login: string } }[]).map(
        i => i.account.login,
      )
    expect(logins()).toEqual(['joegaudet', 'ember-workbench'])
    expect(demo.removeInstallation(61002)).toEqual({ status: 200, body: { removed: 61002 } })
    expect(logins()).toEqual(['joegaudet'])
    expect(demo.installations()['total_count']).toBe(1)
    expect(demo.removeInstallation(61002).status).toBe(404)
  })
})
