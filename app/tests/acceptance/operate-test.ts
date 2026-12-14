import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { FakeClock, OPERATE_NOW, operateAnswer, type FakeHost } from '@kiln/host'
import { OperateHarness, ShellHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const ON = {
  generatedAt: '2026-12-06T21:00:00Z',
  flags: { 'tracker.operate': { value: true, variation: 'on' } },
}

/** A host with the Kiln server: the flags of an owner, and the answer of GET /operate. */
function operateHost(): FakeHost {
  return fakeHost().serve('GET', '/flags', 200, ON).serve('GET', '/operate', 200, operateAnswer())
}

const grid = () => GridHarness.named(ember(), 'The flags')

// Operate (Kiln Tracker FR-3, WI-6): the flags of each source, the rollout of Benchdog and its
// controls, the audit log and the flag sources, for the owners only. The Kiln server gives the
// flags of the user (FR-2): the flag tracker.operate shows Operate in the bar.
module('Acceptance | Operate (Kiln Tracker FR-3, WI-6)', function (hooks) {
  setupApplicationTest(hooks)

  test('with no Kiln server, each flag keeps its default and the bar has no Operate', async function () {
    const { host } = await startKiln(this.owner, fakeHost())
    await visit('/operate')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks', 'Inbox', 'Review requests'])
    await value(() => host.serverCalls).should.eql([])
    await a11yAuditChecked()
  })

  test('an owner opens Operate from the bar, and sees each flag with its source and state', async function () {
    const { host } = await startKiln(this.owner, operateHost(), new FakeClock(OPERATE_NOW))
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.nav.should.eql(['Stacks', 'Inbox', 'Review requests', 'Operate 8 flags'])

    await shell.openNav('Operate')

    await value(currentURL).should.equal('/operate')
    await shell.navCurrent.should.equal('Operate')
    const page = new OperateHarness(ember())
    await page.eyebrow.should.equal('BENCHDOG · 5 FLAGS · 1 ROLLOUT · WAFFLE · 3 FLAGS, READ ONLY')
    await page.environment.should.equal('production')
    await grid().rowCount.should.equal(8)
    await grid().cell(0, 'flag').text.should.contain('driver.playwright')
    await grid().cell(0, 'who').text.should.equal('25% of actors')
    await grid().cell(0, 'state').text.should.equal('Rolling out')
    await grid().cell(4, 'state').text.should.equal('Stale')
    await grid().cell(6, 'who').text.should.equal('Nobody')
    await page.sources.should.eql([
      'Benchdog',
      'Benchdog',
      'Benchdog',
      'Benchdog',
      'Benchdog',
      'Waffle · read only',
      'Waffle · read only',
      'Waffle · read only',
    ])
    await page.providerLinks.should.eql([
      'https://harnessed-web.example.com/admin/waffle/flag/',
      'https://harnessed-web.example.com/admin/waffle/switch/',
      'https://harnessed-web.example.com/admin/waffle/sample/',
    ])
    await page.rollout.should.equal('driver.playwright')
    await page.steps.should.eql([
      '5% (done)',
      '25% (now)',
      '50% (next)',
      '100% (next)',
      'Live after 24 h (next)',
    ])
    await page.controls.should.eql(['Step to 50%', 'Halt the rollout'])
    await page.audit.should.contain('flag.update driver.playwright 5% → 25% Kiln · 2 h ago')
    await page.filedCount.should.equal('1 open')
    await page.filed.should.eql([
      'OPS-4 Remove the flag reporter.html Team OPS · 1 point · filed by the stale-flag report Backlog',
    ])
    await page.flagSources.should.eql([
      'Benchdog Connected Control Step, halt and start again. Reports halts.',
      'Waffle Connected Read only By a read-only database role, polled every 5 minutes, last poll 2 min ago',
      'GitHub deployments Connected No flag Used for features with no flag. Live is the first good production deployment after the merge.',
    ])
    // The sidebar reads Operate for the count of its flags, and the page reads it again.
    await value(() => host.serverCalls).should.eql(['GET /flags', 'GET /operate', 'GET /operate'])
    await a11yAuditChecked()
  })

  test('an owner steps the rollout, and Operate shows the answer of the server', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/step?env=production',
      200,
      operateAnswer({ scenario: 'halted' }),
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await page.step()

    await value(() => host.serverCalls.at(-1)).should.equal(
      'POST /operate/flags/driver.playwright/step?env=production',
    )
    await page.steps.should.contain('Halted at 25% (halted)')
    await page.controls.should.eql(['Start again at 5%'])
    await a11yAuditChecked()
  })

  test('a control that the server refuses shows its error', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/halt?env=production',
      502,
      { error: 'Benchdog did not answer' },
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await page.halt()

    await page.error.should.equal('Benchdog did not answer')
    await page.rollout.should.equal('driver.playwright')
    await a11yAuditChecked()
  })

  test('another environment shows its flags, and no control', async function () {
    const host = operateHost().serve(
      'GET',
      '/operate?env=beta',
      200,
      operateAnswer({ environment: 'beta' }),
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await page.chooseEnvironment('beta')

    await page.environment.should.equal('beta')
    await grid().rowCount.should.equal(5)
    await page.controls.should.eql([])
    await page.rollout.should.equal('No rollout')
    await a11yAuditChecked()
  })

  test('a user who is not an owner sees "Owners only" and no flag', async function () {
    // Benchdog turns tracker.operate on for the group owners only, so this user has it off.
    const host = fakeHost()
      .serve('GET', '/flags', 200, { generatedAt: ON.generatedAt, flags: {} })
      .serve('GET', '/operate', 403, { error: 'Owners only' })
    await startKiln(this.owner, host)

    await visit('/operate')

    await value(currentURL).should.equal('/operate')
    const page = new OperateHarness(ember())
    await page.empty.should.contain('Owners only')
    await page.eyebrow.should.equal('')
    await new ShellHarness(ember()).nav.should.eql(['Stacks', 'Inbox', 'Review requests'])
    await value(() => host.serverCalls).should.eql(['GET /flags', 'GET /operate'])
    await a11yAuditChecked()
  })

  test('a control that the server refuses with a body of another shape shows the status', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/halt?env=production',
      502,
      { error: 7 },
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await page.halt()

    await page.error.should.equal('The server answered 502')
    await a11yAuditChecked()
  })
})
