import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import {
  COMMITS_226,
  FakeHost,
  jobLog,
  linksAnswer,
  listAnswer,
  prAnswer,
  PWA,
  restackAnswer,
  stack12Nodes,
} from '@kiln/host'
import { REST } from '@kiln/github'
import {
  ChecksHarness,
  CommitsHarness,
  ConversationHarness,
  PrFrameHarness,
} from '@kiln/test-support'
import { callsOf, fakeHost, startKiln, withPrAnswers } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PR = '/pr/joegaudet/ember-lattice'
const oid = (seed: string) => seed.padEnd(40, '0')

module('Acceptance | Conversation (FR-10)', function (hooks) {
  setupApplicationTest(hooks)

  test('#226 shows its description, its timeline with "Restacked onto #224", its labels and assignees', async function () {
    await startKiln(this.owner)
    await visit(`${PR}/226/conversation`)

    const conversation = new ConversationHarness(ember())
    await conversation.description.should.match(/Port the test file of the virtualizer first\./)
    await conversation.timeline.should.eql([
      'joegaudet pushed o1aaaaa Port the virtualizer tests',
      'joegaudet pushed o2aaaaa Port the measure tests',
      'joegaudet requested a review from octo-reviewer',
      'joegaudet restacked onto #224',
      'joegaudet commented',
      'joegaudet pushed c3bbbbb Fix the scroll offset test',
      'joegaudet pushed c4bbbbb Port the range extractor tests',
      'octo-reviewer commented',
    ])
    await conversation.timeOf('restacked onto #224').should.equal('2026-12-03T09:10:00Z')
    await conversation.agoOf('restacked onto #224').should.equal('1 d ago')
    await conversation.bodies.should.eql([
      'Note for the reviewers: the measure tests need jsdom.',
      'Looks good. Please keep measure() pure.',
    ])
    await a11yAuditChecked()
  })

  test('the description is untrusted: a script shows as text, and a link opens only http(s)', async function () {
    const host = fakeHost().respond(
      'KilnPr',
      prAnswer({
        226: {
          bodyHTML:
            '<p>Fixes LAT-42</p><script>alert(1)</script><a href="javascript:alert(1)">bad link</a> <a href="https://example.com/x">good link</a>',
        },
      }),
    )
    await startKiln(this.owner, host)
    await visit(`${PR}/226/conversation`)

    const conversation = new ConversationHarness(ember())
    await conversation.description.should.match(/<script>alert\(1\)<\/script>/)
    await conversation.linkOf('bad link').should.equal(null)
    await conversation.linkOf('good link').should.equal('https://example.com/x')
  })
})

module('Acceptance | Commits (FR-11)', function (hooks) {
  setupApplicationTest(hooks)

  test('a line "Since your last review" is above the 2 commits after the review of joegaudet', async function () {
    await startKiln(this.owner)
    await visit(`${PR}/226/commits`)

    const commits = new CommitsHarness(ember())
    await commits.rows.should.eql([
      'Port the virtualizer tests c1aaaaa joegaudet 1 d ago',
      'Port the measure tests c2aaaaa joegaudet 1 d ago',
      'Since your last review',
      'Fix the scroll offset test c3bbbbb joegaudet 6 h ago',
      'Port the range extractor tests c4bbbbb joegaudet 5 h ago',
    ])
    await a11yAuditChecked()
    await commits.open('c3bbbbb')

    await value(currentURL).should.equal(`${PR}/226/files?range=c3bbbbb`)
    await new PrFrameHarness(ember()).selectedTab.should.equal('Files changed 7')
  })

  test('after a restack, the patch IDs find the commits that are new since the review (DEC-21)', async function () {
    // The review of joegaudet was at o2aaaaa, before the restack: the pull request has it no more.
    const reviewed = {
      latestReviews: {
        nodes: [
          {
            author: { login: 'joegaudet' },
            state: 'COMMENTED' as const,
            submittedAt: '2026-12-03T10:00:00Z',
            commit: { oid: oid('o2aaaaa') },
          },
        ],
      },
    }
    const patch = (text: string) => ({
      data: { sha: '', files: [{ filename: 'a.ts', patch: text }] },
    })
    const host = fakeHost()
      .respond('KilnPr', prAnswer({ 226: reviewed }))
      .respond('KilnPrHistory', {
        data: {
          repository: {
            object: { history: { nodes: [{ oid: oid('o2aaaaa') }, { oid: oid('o1aaaaa') }] } },
          },
        },
        rateLimit: { cost: 1, remaining: 4978, resetAt: '2026-12-04T21:00:00Z' },
      })
    // The restack copied o1 to c1 and o2 to c2: the same patches.
    for (const [seed, text] of [
      ['o1aaaaa', '@@ -1 +1 @@\n-a\n+b'],
      ['c1aaaaa', '@@ -4 +4 @@\n-a\n+b'],
      ['o2aaaaa', '@@ -1 +1 @@\n-c\n+d'],
      ['c2aaaaa', '@@ -9 +9 @@\n-c\n+d'],
      ['c3bbbbb', '@@ -1 +1 @@\n-e\n+f'],
      ['c4bbbbb', '@@ -1 +1 @@\n-g\n+h'],
    ] as const)
      host.respond(`GET ${REST.commit.path('joegaudet', 'ember-lattice', oid(seed))}`, patch(text))
    await startKiln(this.owner, host)
    await visit(`${PR}/226/commits`)

    const commits = new CommitsHarness(ember())
    await commits.rows.should.eql([
      'Port the virtualizer tests c1aaaaa joegaudet 1 d ago',
      'Port the measure tests c2aaaaa joegaudet 1 d ago',
      'Since your last review',
      'Fix the scroll offset test c3bbbbb joegaudet 6 h ago',
      'Port the range extractor tests c4bbbbb joegaudet 5 h ago',
    ])
    await commits.isComparing.should.equal(false)
    await value(() => callsOf(host)).should.include('KilnPrHistory joegaudet')
    // The restack does not change the recorded commits of #226.
    await value(() => COMMITS_226.length).should.equal(4)
  })
})

module('Acceptance | Checks (FR-11)', function (hooks) {
  setupApplicationTest(hooks)

  test('the failed job of #229 opens with its annotation and the last 200 lines of its log', async function () {
    const { host } = await startKiln(this.owner)
    await visit(`${PR}/229/checks`)

    const checks = new ChecksHarness(ember())
    await checks.summary.should.equal('1 failing, 3 passed')
    await checks.groups.should.eql([
      [
        'CI',
        [
          'test (chrome) failing',
          'lint passed',
          'test / unit (node 22) passed',
          'typecheck passed',
        ],
      ],
    ])
    const failed = await checks.job('test (chrome)')
    await failed.isOpen.should.equal(true)
    await failed.annotations.should.eql([
      'packages/virtual/tests/measure.test.ts:40 measure > reads the size of a row AssertionError: expected 0 to be 32',
    ])
    await failed.log.should.have.length(200)
    await value(async () => (await failed.log())[0]).should.equal('step 51 ok')
    await value(async () => (await failed.log()).at(-1)).should.equal(
      '##[error]Process completed with exit code 1.',
    )
    await failed
      .linkOf('Open on GitHub')
      .should.equal('https://github.com/joegaudet/ember-lattice/actions/runs/7001/job/9001')
    await value(() => callsOf(host)).should.include(
      'GET /repos/joegaudet/ember-lattice/actions/jobs/9001/logs joegaudet',
    )
    await a11yAuditChecked()

    const lint = await checks.job('lint')
    await lint.isOpen.should.equal(false)
    await lint.toggle()
    await lint.isOpen.should.equal(true)
    await lint
      .linkOf('Open on GitHub')
      .should.equal('https://github.com/joegaudet/ember-lattice/actions/runs/7001/job/7229')
  })

  test('a failed job with an empty log says so', async function () {
    const host = withPrAnswers(fakeHost()).respond(
      'GET /repos/joegaudet/ember-lattice/actions/jobs/9001/logs',
      { data: '' },
    )
    await startKiln(this.owner, host)
    await visit(`${PR}/229/checks`)

    const failed = await new ChecksHarness(ember()).job('test (chrome)')
    await failed.log.should.eql([])
    await failed.logNote.should.equal('The log is empty.')
    await a11yAuditChecked()
  })

  test('the PWA cannot read a log: the failed job links to it on GitHub', async function () {
    const host = withPrAnswers(
      new FakeHost({ capabilities: PWA, accounts: [{ login: 'joegaudet', source: 'app' }] })
        .respond('KilnList', listAnswer(stack12Nodes()))
        .respond('KilnRestack', restackAnswer())
        .respond('KilnLinks', linksAnswer()),
    )
    await startKiln(this.owner, host)
    await visit(`${PR}/229/checks`)

    const failed = await new ChecksHarness(ember()).job('test (chrome)')
    await failed.log.should.eql([])
    await failed.logNote.should.equal(
      'Kiln in the browser cannot read the log of a job. Open the log on GitHub.',
    )
    await failed
      .linkOf('Open on GitHub')
      .should.equal('https://github.com/joegaudet/ember-lattice/actions/runs/7001/job/9001')
    await value(() => callsOf(host).some(call => call.includes('/logs'))).should.be.false()
    // The fake has a log for the job: the PWA does not read it.
    await value(() => jobLog().length).should.be.above(0)
  })
})
