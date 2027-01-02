import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { GitHubError, GitHubErrorKind } from '@kiln/github'
import { loadList } from '@kiln/stacks'
import { ListCache, MemoryKeyStore, type CachedAnswer } from '@kiln/web'
import {
  AccountSwitchHarness,
  InspectorSkeletonHarness,
  RowsSkeletonHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
  StackPageHarness,
  StickPlansHarness,
  TreeHarness,
  IssuesHarness,
} from '@kiln/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  MemoryTeamSource,
  firstListAnswer,
  listAnswer,
  listNode,
  operateAnswer,
  stack12Nodes,
} from '@kiln/host'
import { HAR_NOW, harTeam } from '@kiln/tracker-docs/testing'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import { START, callsOf, fakeHost, startDesktop, startKiln } from 'kiln/tests/helpers/kiln'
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

      await list.skeleton.columns.should.eql(['Pull request', 'Review', 'Checks', 'Restack'])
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

    // The full answer takes 5 to 6 seconds for a long list, so the rows come from a fast query.
    test('the rows show while GitHub still reads the checks', async function () {
      const host = fakeHost().respond('KilnFirstList', firstListAnswer(stack12Nodes()))
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/?view=cards')
      const list = new StackListHarness(ember())
      await list.prs.count.should.equal(4)
      await list.skeleton.should.be.absent()
      await list.progress.should.be.true()
      await list.state.status.should.equal('Kiln reads the checks')
      await new SidebarHarness(ember()).foot.should.equal('J joegaudet Kiln reads GitHub…')
      await a11yAuditChecked()

      release()
      await visiting
      await list.prs.count.should.equal(4)
      await list.progress.should.be.false()
      await list.state.should.be.absent()
    })

    test('a stack reads the list again when only its first rows came', async function () {
      let reads = 0
      const host = fakeHost()
        .respond('KilnFirstList', firstListAnswer(stack12Nodes()))
        .respond('KilnList', () => {
          if (++reads === 1) throw new Error('GitHub did not answer.')
          return listAnswer(stack12Nodes())
        })
      await startKiln(this.owner, host)
      await visit('/?view=cards')
      const list = new StackListHarness(ember())
      await list.error.should.equal('Kiln could not read the list: GitHub did not answer.')

      await visit('/stack/joegaudet/ember-lattice/12')

      await new StackPageHarness(ember()).tiles.should.contain('Checks 1 failing')
      // The names of the failed checks come from the query of the pull request.
      await value(() => callsOf(host).includes('KilnPr joegaudet')).should.be.true()
    })

    test('a stack that opens before the full list waits for its checks', async function () {
      const host = fakeHost().respond('KilnFirstList', firstListAnswer(stack12Nodes()))
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)
      const visiting = visit('/?view=cards')
      await new StackListHarness(ember()).prs.count.should.equal(4)

      const opening = visit('/stack/joegaudet/ember-lattice/12')
      // Not `settled`: the full list still waits.
      await new Promise(resolve => setTimeout(resolve, 200))
      release()
      await visiting.catch(() => undefined)
      await opening

      await new StackPageHarness(ember()).tiles.should.contain('Checks 1 failing')
      await value(() => callsOf(host).includes('KilnPr joegaudet')).should.be.true()
    })

    // One long read of GitHub held the issues before: the sidebar opened the team after the list.
    test('the issues open while GitHub still reads the list', async function () {
      const team = new MemoryTeamSource(harTeam(yjsEngine({ now: () => HAR_NOW })).doc, 'joegaudet')
      const host = fakeHost().serve('GET', '/flags', 200, flagsOn('tracker.issues')).withTeam(team)
      const release = host.hold('KilnList')
      await startKiln(this.owner, host)

      const visiting = visit('/')
      await new ShellHarness(ember()).nav.should.include('Issues 9')

      release()
      await visiting
    })

    test('a read that fails after the user opens another list changes nothing', async function () {
      const lists = listAnswer(stack12Nodes(), { inbox: 4 })
      const created = (variables: Record<string, unknown>) =>
        / author:@me/.test(String(variables['search']))
      const host = fakeHost().respond('KilnList', variables => {
        if (created(variables)) throw new Error('The first read failed.')
        return lists
      })
      const release = host.hold('KilnList', created)
      const releaseInbox = host.hold('KilnList', variables => !created(variables))
      await startKiln(this.owner, host)
      const visiting = visit('/').catch(() => undefined)
      await value(listAsked(host)).should.be.true()
      const router = this.owner.lookup('service:router') as RouterService
      void router.transitionTo({ queryParams: { list: 'inbox' } })
      const shell = new ShellHarness(ember())
      await shell.title.should.equal('Inbox')
      const list = new StackListHarness(ember())

      release()
      // Not `settled`: the read of the Inbox still waits.
      await new Promise(resolve => setTimeout(resolve, 20))
      await list.error.should.equal('')
      await list.skeleton.should.not.be.absent()

      releaseInbox()
      await visiting
      await list.skeleton.should.be.absent()
      await list.error.should.equal('')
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
      await new IssuesHarness(ember()).empty.should.equal('')
      await value(async () => (await new IssuesHarness(ember()).rows()).join()).should.include(
        'HAR-62',
      )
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

/** 8:02 AM in New York: the time of the last list in the cache, one hour before the clock. */
const CACHED_AT = START - 60 * 60 * 1000

/** The cache of the host service, with the last list of joegaudet: stack #12 at 8:02 AM. */
async function cacheWithLastList(owner: Owner): Promise<ListCache> {
  const service = owner.lookup('service:host') as HostService
  const cache = new ListCache(new MemoryKeyStore())
  const answers: CachedAnswer[] = []
  await loadList(async (query, variables) => {
    const answer = await fakeHost().github.graphql(query, variables, 'joegaudet')
    answers.push({ query, variables, answer })
    return answer
  }, 'created')
  await cache.put('joegaudet', 'created', { at: CACHED_AT, answers })
  service.listCache = cache
  return cache
}

const withNewPr = () => [...stack12Nodes(), listNode({ number: 41, title: 'Add the docs' })]

// Board Loading B (the loading state, chosen by the owner on 2026-12-14): on a repeat visit, the
// last list of the account shows at once from the cache, then Kiln updates it in place.
module('Acceptance | a repeat visit: the last list first (board Loading B)', function (hooks) {
  setupApplicationTest(hooks)

  test('the last list shows at once, with the time of the list, while Kiln updates it', async function () {
    const cache = await cacheWithLastList(this.owner)
    const host = fakeHost(withNewPr())
    const release = host.hold('KilnList')
    await startKiln(this.owner, host)

    const visiting = visit('/?view=cards')
    await value(listAsked(host)).should.be.true()
    const list = new StackListHarness(ember())
    const sidebar = new SidebarHarness(ember())

    await list.skeleton.should.be.absent()
    await list.prs.count.should.equal(4)
    await list.state.status.should.equal('From 8:02 AM · Kiln updates the list')
    await list.state.running.should.be.true()
    await list.progress.should.be.true()
    await list.refreshDisabled.should.be.false()
    await sidebar.foot.should.equal('J joegaudet Showing 8:02 AM · updating…')
    await a11yAuditChecked()

    release()
    await visiting
    await list.state.status.should.equal('Updated just now')
    await list.state.running.should.be.false()
    await list.progress.should.be.false()
    await list.cards.count.should.equal(2)
    await sidebar.foot.should.equal('J joegaudet Updated just now')
    // The cache has the new list now, with the time of the clock.
    await value(async () => (await cache.get('joegaudet', 'created', START))?.at).should.equal(
      START,
    )
  })

  test('"Updated just now" ends at the next read of the timer, and the foot shows the time again', async function () {
    await cacheWithLastList(this.owner)
    const { clock } = await startKiln(this.owner)
    await visit('/')
    const list = new StackListHarness(ember())
    await list.state.status.should.equal('Updated just now')

    clock.tick(60_000)
    await settled()

    await list.state.should.be.absent()
    await new SidebarHarness(ember()).foot.should.match(/^J joegaudet Updated \d{1,2}:\d{2}/)
  })

  // The foot has no points now, so Refresh needs its own answer: the words of a new list.
  test('Refresh says "Updated just now" in the toolbar and in the foot', async function () {
    await startKiln(this.owner)
    await visit('/')
    const list = new StackListHarness(ember())
    await new SidebarHarness(ember()).foot.should.match(/^J joegaudet Updated \d{1,2}:\d{2}/)

    await list.refresh()

    await list.state.status.should.equal('Updated just now')
    await new SidebarHarness(ember()).foot.should.equal('J joegaudet Updated just now')
    await a11yAuditChecked()
  })

  test('GitHub refuses the token: the last lists of the account leave the device', async function () {
    const cache = await cacheWithLastList(this.owner)
    const host = fakeHost().respond(
      'KilnList',
      new GitHubError(GitHubErrorKind.Auth, 'Bad credentials', { status: 401 }),
    )
    await startKiln(this.owner, host)

    await visit('/')

    await value(async () => await cache.get('joegaudet', 'created', START)).should.equal(null)
  })

  test('a stack of the last list opens while Kiln updates the list', async function () {
    await cacheWithLastList(this.owner)
    const host = fakeHost()
    const release = host.hold('KilnList')
    await startKiln(this.owner, host)

    const visiting = visit('/')
    await value(listAsked(host)).should.be.true()
    const opening = visit('/stack/joegaudet/ember-lattice/12')

    await value(currentURL).should.equal('/stack/joegaudet/ember-lattice/12')
    release()
    await visiting.catch(() => undefined)
    await opening
  })

  test('Refresh while an update hangs reads again, and the late answer changes nothing', async function () {
    await cacheWithLastList(this.owner)
    let reads = 0
    const host = fakeHost(withNewPr())
    const release = host.hold('KilnList', () => ++reads === 1)
    await startKiln(this.owner, host)
    const visiting = visit('/?view=cards')
    await value(listAsked(host)).should.be.true()
    const list = new StackListHarness(ember())
    await list.cards.count.should.equal(1)

    const refreshing = list.refresh()

    await list.cards.count.should.equal(2)
    await list.state.status.should.equal('Updated just now')
    release()
    await visiting
    await refreshing
    await list.cards.count.should.equal(2)
    await list.state.status.should.equal('Updated just now')
  })

  test('the first visit has no status in the toolbar: board Loading A, then board Stacks', async function () {
    await startKiln(this.owner)
    await visit('/')

    await new StackListHarness(ember()).state.should.be.absent()
    await new ShellHarness(ember()).toolbar.should.equal(
      'Stacks 4 pull requests Tree Cards Graph Refresh',
    )
  })

  test('a cached list of another account does not show', async function () {
    await cacheWithLastList(this.owner)
    const host = fakeHost(undefined, ['octocat'])
    const release = host.hold('KilnList')
    await startKiln(this.owner, host)

    const visiting = visit('/')
    await value(listAsked(host)).should.be.true()
    const list = new StackListHarness(ember())

    await list.skeleton.rows.should.eql([4, 2])

    release()
    await visiting
  })

  test('a failed update keeps the last list and says why', async function () {
    await cacheWithLastList(this.owner)
    const host = fakeHost().respond(
      'KilnList',
      new GitHubError(GitHubErrorKind.Network, 'GitHub did not answer'),
    )
    await startKiln(this.owner, host)

    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.error.should.equal('The list did not refresh: GitHub did not answer')
    await list.cards.label.should.equal('Lattice plan')
    await list.state.should.be.absent()
    await a11yAuditChecked()
  })

  test('Sign out deletes the last lists of that account, and keeps the lists of others', async function () {
    const cache = await cacheWithLastList(this.owner)
    const host = fakeHost()
    host.addAccount({ login: 'octo-app', source: 'app' })
    await startDesktop(this.owner, host)
    await visit('/')
    const switcher = new AccountSwitchHarness(ember())
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await switcher.select('octo-app')
    await value(
      async () => (await cache.get('octo-app', 'created', START)) !== null,
    ).should.be.true()

    await menu.open()
    await menu.select('Sign out')
    await settled()

    await value(async () => await cache.get('octo-app', 'created', START)).should.equal(null)
    await value(
      async () => (await cache.get('joegaudet', 'created', START)) !== null,
    ).should.be.true()
  })
})
