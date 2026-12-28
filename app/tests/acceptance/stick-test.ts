import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { TimelineHarness } from '@ember-lattice/test-support'
import {
  harnessedDocs,
  latticeDocs,
  latticeLinks,
  latticeLinksV3,
  latticeLinksV3With,
  linksAnswer,
  stack12Nodes,
  stack5Nodes,
  type FakeHost,
} from '@kiln/host'
import {
  ShellHarness,
  StickInspectorHarness,
  StickPlansHarness,
  StoryStickHarness,
} from '@kiln/test-support'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import { callsOf, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const TEMPLATE = '/stick/joegaudet/ember-lattice/2026-12-04-template-configuration'
const stick = () =>
  TimelineHarness.named(ember(), 'The story stick of The template is the configuration')

/** The list of stack #12, and ember-lattice with this links.json. */
function stickHost(links: object = latticeLinksV3()): FakeHost {
  return fakeHost().respond(
    'KilnLinks',
    linksAnswer({ 'joegaudet/ember-lattice': latticeDocs(links) }),
  )
}

/** Starts Kiln with the story stick on or off (Kiln Tracker FR-2). */
async function startStick(owner: Owner, host: FakeHost = stickHost(), on = true) {
  ;(owner.lookup('service:flags') as FlagsService).use({ [Flag.StoryStick.value]: on })
  return startKiln(owner, host)
}

module('Acceptance | the story stick of a plan (Kiln Tracker FR-7)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag off, the bar has no link to the stick, and #/stick shows the list', async function () {
    await startStick(this.owner, stickHost(), false)

    await visit('/stick')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks 1', 'Inbox', 'Review requests'])
    await visit(TEMPLATE)
    await value(currentURL).should.equal('/')
    await a11yAuditChecked()
  })

  // Board Sidebar: the Tracker group has Story stick.
  test('with the flag on, #/stick lists the plans of the repos of the list, and the sidebar marks Story stick', async function () {
    const { host } = await startStick(this.owner)
    await visit('/stick')
    const shell = new ShellHarness(ember())
    // The link opens the newest plan with estimates, and counts the median of its plan end.
    await shell.nav.should.eql(['Stacks 1', 'Inbox', 'Review requests', 'Story stick 38 d'])

    await value(currentURL).should.equal('/stick')
    await shell.navCurrent.should.equal('Story stick')
    const plans = new StickPlansHarness(ember())
    await plans.plans.should.eql([
      'Lattice plan joegaudet/ember-lattice · 2 work items',
      'The template is the configuration joegaudet/ember-lattice · 11 work items',
    ])
    await a11yAuditChecked()
    // The stick reads the links that the list read: no new query.
    await value(() => callsOf(host)).should.eql([
      'KilnList joegaudet',
      'KilnFirstList joegaudet',
      'KilnRestack joegaudet',
      'KilnLinks joegaudet',
      'KilnLadders joegaudet',
    ])

    await plans.open('The template is the configuration')

    await value(currentURL).should.equal(TEMPLATE)
    await new StoryStickHarness(ember()).plan.should.equal('The template is the configuration')
  })

  test('with no plan with estimates, the link of the sidebar opens the list of the plans', async function () {
    await startStick(this.owner, stickHost(latticeLinks()))
    await visit('/')

    await new ShellHarness(ember()).openNav('Story stick')

    await value(currentURL).should.equal('/stick')
  })

  test('with the plans of two repos, the link of the sidebar opens the newest one', async function () {
    const host = fakeHost([...stack12Nodes(), ...stack5Nodes()]).respond(
      'KilnLinks',
      linksAnswer({
        'joegaudet/ember-lattice': latticeDocs(latticeLinksV3()),
        'joegaudet/harnessed': harnessedDocs(),
      }),
    )
    await startStick(this.owner, host)
    await visit('/')

    await new ShellHarness(ember()).openNav('Story stick')

    await value(currentURL).should.equal(TEMPLATE)
  })

  // Board Stick shows one plan: the link of the sidebar opens it, and the breadcrumb goes back to the list.
  test('the link of the sidebar opens the newest plan with estimates, and the breadcrumb opens the list of the plans', async function () {
    await startStick(this.owner)
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.openNav('Story stick')

    await value(currentURL).should.equal(TEMPLATE)
    await shell.navCurrent.should.equal('Story stick')
    const page = new StoryStickHarness(ember())
    await page.plan.should.equal('The template is the configuration')
    await page.stats.should.eql([
      'Span 30 to 53 days, median 38',
      'The medians alone 34 days',
      'Work 55 days · done 18 · left 37',
    ])
    await a11yAuditChecked()

    await page.openPlans()

    await value(currentURL).should.equal('/stick')
    await new StickPlansHarness(ember()).plans.should.have.length(2)
  })

  test('#/stick reads the list first when the page opens there', async function () {
    await startStick(this.owner)

    await visit('/stick')

    await new StickPlansHarness(ember()).plans.should.have.length(2)
    await a11yAuditChecked()
  })

  test('#/stick says so when no repo of the list has a plan', async function () {
    await startStick(
      this.owner,
      fakeHost().respond('KilnLinks', linksAnswer({ 'joegaudet/ember-lattice': {} })),
    )

    await visit('/stick')

    const plans = new StickPlansHarness(ember())
    await plans.plans.should.eql([])
    await plans.empty.should.equal(
      'No plan yet Kiln reads the plans from the links.json of the knowledge base of each repo in your stacks.',
    )
    await a11yAuditChecked()
  })

  test('the stick places the bars by blockers, in rows by team, with the ranges and the band', async function () {
    await startStick(this.owner)

    await visit(TEMPLATE)

    const page = new StoryStickHarness(ember())
    await page.choices.should.eql(['By blockers only', 'The whole plan'])
    await page.lanesLabel.should.equal('')
    const bars = stick()
    await bars.groups.should.eql(['Render', 'Editing and UI', 'Data and UI', 'UI', 'Docs'])
    await bars.renderedBarIds.should.eql([
      'WI-1',
      'WI-8',
      'WI-2',
      'WI-3',
      'WI-4',
      'WI-5',
      'WI-10',
      'WI-6',
      'WI-7',
      'WI-9',
      'WI-11',
    ])
    await bars
      .rowTitle('WI-7')
      .should.equal('WI-7 Grid API for the chrome, the state host and the server row model')
    await bars.barSpan('WI-10').should.eql({ start: 18, end: 26 })
    await bars
      .barText('WI-10')
      .should.equal(
        'WI-10: Test fixtures in the template form, 5, 8 and 13 days, starts at 18, To do',
      )
    await bars.tone('WI-1').should.equal('done')
    await bars.tone('WI-8').should.equal('review')
    await bars.tone('WI-6').should.equal('started')
    await bars.tone('WI-11').should.equal('todo')
    await bars.isCritical('WI-11').should.be.true()
    await bars.isCritical('WI-7').should.be.false()
    await bars.range('WI-11').should.eql({ from: 31, to: 47 })
    await bars.range('WI-1').should.equal(null)
    // The simulation runs in the Web Worker. The stats and the band wait for its range.
    await page.stats.should.eql([
      'Span 30 to 53 days, median 38',
      'The medians alone 34 days',
      'Work 55 days · done 18 · left 37',
    ])
    await bars.band.should.eql({
      label: 'The plan ends',
      from: 30.3,
      to: 52.6,
      marks: [
        { at: 30.3, label: 'min 30', shape: 'line' },
        { at: 37.7, label: 'median 38', shape: 'line' },
        { at: 52.6, label: 'max 53', shape: 'line' },
        { at: 34, label: '', shape: 'diamond' },
      ],
    })
    await page.legend.should.eql([
      'Done',
      'In review',
      'Started',
      'To do',
      'Critical path',
      'Range: optimistic to pessimistic',
    ])
    await page.loop.should.equal('')
    await a11yAuditChecked()
  })

  test('a selected bar gives its reasons in the panel, and the URL keeps it', async function () {
    await startStick(this.owner)
    await visit(TEMPLATE)
    const panel = new StickInspectorHarness(ember())
    // Board Stick: at the start the panel shows the next bar to do, WI-7.
    await stick().selectedBarId.should.equal('WI-7')
    await value(currentURL).should.equal(TEMPLATE)

    await stick().select('WI-7')

    await stick().selectedBarId.should.equal('WI-7')
    await panel.place.should.equal('WI-7 · Data and UI')
    await panel.name.should.equal(
      'Grid API for the chrome, the state host and the server row model',
    )
    await panel.state.should.equal('To do')
    await panel.estimates.should.eql(['3 optimistic', '5 likely', '8 pessimistic'])
    await panel.lines.should.eql([
      'With the median it ends at 13, and with the range between 11 and 16.',
      'It starts at 8 days, after WI-4 (Engine options and features as grid args).',
      'Slack 5 days with the medians. It sets the span in 7% of the runs.',
    ])
    await panel.blockedBy.should.equal('WI-4')
    await panel.blocks.should.equal('WI-9, WI-10')
    await panel.planEnds.should.equal(
      'Between 30 and 53 days, median 38, in 2,000 runs of the ranges.',
    )
    await value(currentURL).should.equal(`${TEMPLATE}?item=WI-7`)
    await a11yAuditChecked()

    await visit(`${TEMPLATE}?item=WI-1`)

    await stick().selectedBarId.should.equal('WI-1')
    await panel.place.should.equal('WI-1 · Render')
    await panel.state.should.equal('Done')
    await panel.lines.should.eql([
      'Done at 5 days.',
      'It starts at 0: it has no blocker.',
      'Slack 0 days with the medians. It sets the span in 100% of the runs.',
    ])
    await panel.blockedBy.should.equal('None')
    await panel.blocks.should.equal('WI-2, WI-3, WI-4')
  })

  test('in the lane mode, the main team gets 1 to 3 lanes, and each lane does one bar at a time', async function () {
    await startStick(this.owner)
    await visit(TEMPLATE)
    const page = new StoryStickHarness(ember())

    await page.choose('One bar at a time in each lane')

    await page.lanesLabel.should.equal('Lanes of Render')
    await page.choices.should.eql(['One bar at a time in each lane', '1', 'The whole plan'])

    await page.choose('2')

    await value(currentURL).should.equal(`${TEMPLATE}?lanes=2&mode=lanes`)
    const bars = stick()
    await bars.groups.should.eql([
      'Render · lane 1',
      'Render · lane 2',
      'Editing and UI',
      'Data and UI',
      'UI',
      'Docs',
    ])
    await bars.renderedBarIds.should.eql([
      'WI-1',
      'WI-2',
      'WI-4',
      'WI-8',
      'WI-10',
      'WI-3',
      'WI-5',
      'WI-6',
      'WI-7',
      'WI-9',
      'WI-11',
    ])
    await page.stats.should.eql([
      'Span 32 to 54 days, median 39',
      'The medians alone 34 days',
      'Work 55 days · done 18 · left 37',
    ])
    await a11yAuditChecked()
  })

  test('What is left draws no bar for done work, and starts the axis at what is open', async function () {
    await startStick(this.owner)
    await visit(TEMPLATE)
    const page = new StoryStickHarness(ember())

    await page.choose('What is left')

    await value(currentURL).should.equal(`${TEMPLATE}?view=left`)
    await stick().renderedBarIds.should.eql([
      'WI-4',
      'WI-5',
      'WI-8',
      'WI-10',
      'WI-6',
      'WI-7',
      'WI-9',
      'WI-11',
    ])
    await page.stats.should.eql([
      'Span 20 to 42 days, median 28',
      'The medians alone 24 days',
      'Work 55 days · done 18 · left 37',
    ])
    await a11yAuditChecked()
  })

  test('an item with no estimate uses the team default, and the stats count it', async function () {
    await startStick(
      this.owner,
      stickHost(latticeLinksV3With({ 'WI-9': { min: null, median: 0, max: null } })),
    )

    await visit(TEMPLATE)

    await stick().tone('WI-9').should.equal('defaulted')
    await new StoryStickHarness(ember()).stats.should.contain('No estimate 1')
    await a11yAuditChecked()
  })

  test('a loop of blockers places no bar of the loop, and the page names it', async function () {
    await startStick(this.owner, stickHost(latticeLinksV3With({ 'WI-1': { depends: ['WI-11'] } })))

    await visit(TEMPLATE)

    const page = new StoryStickHarness(ember())
    await page.loop.should.equal(
      'Not placed: WI-1, WI-2, WI-3, WI-4, WI-5, WI-6, WI-7, WI-9, WI-10 and WI-11. They block each other in a loop: WI-1 → WI-11 → WI-9 → WI-7 → WI-4 → WI-1. Remove one blocker to place them.',
    )
    await page.stats.should.contain('Not placed 10')
    await stick().renderedBarIds.should.eql(['WI-8'])
    await a11yAuditChecked()
  })

  test('a plan of links.json version 1 has no estimates: the page says so and draws no stick', async function () {
    await startStick(this.owner, stickHost(latticeLinks()))

    await visit('/stick/joegaudet/ember-lattice/2026-12-01-lattice-plan')

    const page = new StoryStickHarness(ember())
    await page.plan.should.equal('Lattice plan')
    await page.notice.should.equal(
      'This plan has no estimates The links.json of joegaudet/ember-lattice is version 1. Build the knowledge base with a skillsaw that writes version 3: it gives each work item its three estimates in days, its team and its state.',
    )
    await stick().should.be.absent()
    await a11yAuditChecked()
  })

  test('a plan that the knowledge base does not have, or a repo with no links.json, gets a message', async function () {
    await startStick(this.owner)

    await visit('/stick/joegaudet/ember-lattice/2026-01-01-nothing')

    const page = new StoryStickHarness(ember())
    await page.notice.should.equal(
      'Kiln found no plan The knowledge base of joegaudet/ember-lattice has no plan 2026-01-01-nothing.',
    )
    await a11yAuditChecked()

    await visit('/stick/joegaudet/kiln/2026-12-06-kiln-tracker')

    await page.notice.should.equal(
      'Kiln found no plan The repo joegaudet/kiln has no links.json of a knowledge base.',
    )
  })
})
