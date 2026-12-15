import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import {
  InspectorSkeletonHarness,
  RowsSkeletonHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
  StickPlansHarness,
  TreeHarness,
} from '@kiln/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { MemoryTeamSource, operateAnswer } from '@kiln/host'
import { HAR_NOW, harTeam } from '@kiln/tracker-docs/testing'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import { callsOf, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

/** True when the fake has the list query of the first read, and holds it. */
const listAsked = (host: ReturnType<typeof fakeHost>) => () =>
  callsOf(host).some(call => call.startsWith('KilnList'))

// Board Loading A (the loading state, chosen by the owner on 2026-12-14): on the first visit, the
// three panes show at once, with skeleton bars, while GitHub reads the list. The routes do not
// wait for GitHub.
module(
  'Acceptance | the first visit: three panes with skeleton rows (board Loading A)',
  function (hooks) {
    setupApplicationTest(hooks)

    test('the list shows the skeleton rows, not a spinner, while GitHub reads the list', async function () {
      const host = fakeHost()
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/')
      await value(listAsked(host)).should.be.true()
      const list = new StackListHarness(ember())

      await list.skeleton.columns.should.eql([
        'Pull request',
        'Review',
        'Checks',
        'Restack',
        'State',
      ])
      await list.skeleton.rows.should.eql([4, 2])
      await list.skeleton.status.should.equal('Kiln reads your pull requests from GitHub.')
      await list.busy.should.be.true()
      await new ShellHarness(ember()).toolbar.should.equal('Stacks Tree Cards Graph Refresh')
      await list.refreshDisabled.should.be.true()
      await a11yAuditChecked()

      release()
      await visiting
      await list.skeleton.should.be.absent()
      await list.busy.should.be.false()
      await list.refreshDisabled.should.be.false()
      await new TreeHarness(ember()).should.not.be.absent()
    })

    test('the sidebar shows skeleton bars in the place of the tree, and its foot says that Kiln reads GitHub', async function () {
      const host = fakeHost()
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/')
      await value(listAsked(host)).should.be.true()
      const sidebar = new SidebarHarness(ember())

      await sidebar.treeSkeleton.should.equal(7)
      await sidebar.foot.should.equal('J joegaudet Kiln reads GitHub…')

      release()
      await visiting
      await sidebar.treeSkeleton.should.equal(0)
      await sidebar.foot.should.match(/^J joegaudet Updated \d{1,2}:\d{2}/)
    })

    test('the inspector shows the skeleton of a stack summary while GitHub reads the list', async function () {
      const host = fakeHost()
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/')
      await value(listAsked(host)).should.be.true()
      const inspector = new InspectorSkeletonHarness(ember())

      await inspector.cards.should.equal(3)

      release()
      await visiting
      await inspector.should.be.absent()
    })

    test('the plans of the Story stick do not wait for the list', async function () {
      await useFlag(this.owner, Flag.StoryStick)
      const host = fakeHost()
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/stick')
      await value(listAsked(host)).should.be.true()

      const plans = new StickPlansHarness(ember())
      await new ShellHarness(ember()).toolbar.should.equal('Story stick')
      await plans.loading.should.be.true()
      await plans.empty.should.equal('')
      await a11yAuditChecked()

      release()
      await visiting
      await plans.loading.should.be.false()
    })

    test('Operate shows skeleton rows while the Kiln server reads the flags', async function () {
      const host = fakeHost()
        .serve('GET', '/flags', 200, flagsOn('tracker.operate'))
        .serve('GET', '/operate', 200, operateAnswer())
      const release = host.hold('GET /operate')
      await startKiln(this.owner, host)

      const visiting = visit('/operate')
      await value(() => host.serverCalls.includes('GET /operate')).should.be.true()
      const rows = new RowsSkeletonHarness(ember())

      await rows.status.should.equal('Kiln reads the flags.')
      await new ShellHarness(ember()).toolbar.should.equal('Operate')
      await a11yAuditChecked()

      release()
      await visiting
      await rows.should.be.absent()
    })

    test('the issues show skeleton rows while the team room opens', async function () {
      const team = new MemoryTeamSource(harTeam(yjsEngine({ now: () => HAR_NOW })).doc, 'joegaudet')
      const host = fakeHost().serve('GET', '/flags', 200, flagsOn('tracker.issues')).withTeam(team)
      const release = host.hold('openTeam')
      await startKiln(this.owner, host)

      const visiting = visit('/issues')
      const rows = new RowsSkeletonHarness(ember())

      await rows.status.should.equal('Kiln opens the issues of your team.')
      await a11yAuditChecked()

      release()
      await visiting
      await rows.should.be.absent()
    })
  },
)

/** The answer of GET /flags of the Kiln server with one flag on. */
const flagsOn = (flag: string) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: { [flag]: { value: true, variation: 'on' } },
})

async function useFlag(owner: Owner, flag: Flag): Promise<void> {
  ;(owner.lookup('service:flags') as FlagsService).use({ [flag.value]: true })
}
