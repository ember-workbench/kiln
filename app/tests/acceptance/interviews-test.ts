import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ChatHarness } from '@foreman-ts/test-support'
import {
  fakeForeman,
  INTERVIEW_FOLDER,
  INTERVIEW_PRD_QUESTION,
  INTERVIEW_QUESTION,
} from '@kiln/host'
import { InterviewsHarness, ShellHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'

const LINE = 'Virtual scroll for long lists'

/** A desktop host that can run Foreman. With `folder` null, the user picks no folder. */
function foremanHost(folder: string | null = INTERVIEW_FOLDER) {
  const host = fakeHost()
  host.foreman = fakeForeman(folder)
  return host
}

// The interviews with Foreman (plan "Kiln, pared down", K-5): the list and the form.
module('Acceptance | Interviews (K-5)', function (hooks) {
  setupApplicationTest(hooks)

  test('a host with no Foreman has no Interviews link, and its page shows the list of stacks', async function () {
    await startKiln(this.owner)
    await visit('/interviews')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks 1', 'Inbox', 'Review requests'])
  })

  test('the user starts an interview with a kind, one line and a repo folder', async function () {
    await startKiln(this.owner, foremanHost())
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.nav.should.eql(['Interviews', 'Stacks 1', 'Inbox', 'Review requests'])

    await shell.openNav('Interviews')
    const page = new InterviewsHarness(ember())
    await value(currentURL).should.equal('/interviews')
    await shell.toolbar.should.equal('Interviews')
    await shell.navCurrent.should.equal('Interviews')
    await page.empty.should.equal(
      'Kiln holds no feature. Kiln keeps each feature for the next start.',
    )
    await page.kind.should.equal('Idea')
    await page.canStart.should.equal(false)
    await a11yAuditChecked()

    await page.fillText(LINE)
    await page.start()

    await value(currentURL).should.equal('/interview/interview-1')
    await shell.toolbar.should.equal(`Interviews / ${LINE}`)
    await new ChatHarness(ember()).thread.bodies.should.eql([
      `/skillsaw:idea ${LINE}`,
      INTERVIEW_QUESTION,
    ])

    await shell.openNav('Interviews')
    await page.empty.should.equal('')
    await page.interviews.should.eql([`Idea ${LINE} ${INTERVIEW_FOLDER}`])
    await page.open(LINE)
    await value(currentURL).should.equal('/interview/interview-1')
  })

  test('a PRD interview starts the PRD skill', async function () {
    await startKiln(this.owner, foremanHost())
    await visit('/interviews')
    const page = new InterviewsHarness(ember())

    await page.pickKind('PRD')
    await page.fillText(LINE)
    await page.start()

    const chat = new ChatHarness(ember())
    await value(async () => (await chat.thread.bodies())[0]).should.equal(`/skillsaw:prd ${LINE}`)
    await value(async () => (await chat.thread.bodies())[1]).should.contain(INTERVIEW_PRD_QUESTION)
  })

  test('with no folder, no interview starts', async function () {
    await startKiln(this.owner, foremanHost(null))
    await visit('/interviews')
    const page = new InterviewsHarness(ember())

    await page.fillText(LINE)
    await page.start()

    await value(currentURL).should.equal('/interviews')
    await page.interviews.should.eql([])
  })

  test('an interview that Kiln does not hold opens the list of interviews', async function () {
    await startKiln(this.owner, foremanHost())
    await visit('/interview/interview-9')

    await value(currentURL).should.equal('/interviews')
  })
})
