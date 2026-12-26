import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ChatHarness } from '@foreman-ts/test-support'
import {
  fakeForeman,
  INTERVIEW_ADR_PATH,
  INTERVIEW_DRAFT_PATH,
  INTERVIEW_PRD_CHOICES,
  INTERVIEW_PRD_COUNT,
  INTERVIEW_PRD_PATH,
  INTERVIEW_PRD_WHY,
  INTERVIEW_PRD_QUESTION,
  INTERVIEW_QUESTION,
} from '@kiln/host'
import {
  FeatureDocumentsHarness,
  FeatureHarness,
  InterviewQuestionHarness,
  InterviewsHarness,
  SidebarHarness,
} from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'
import type InterviewsService from 'kiln/services/interviews'

const LINE = 'Virtual scroll for long lists'

const lastBody = (chat: ChatHarness) =>
  value(async () => ((await chat.thread.bodies()).at(-1) ?? '').replace(/\s+/g, ' ').trim())

// Design A of the plan "Kiln, pared down": one feature has its idea, its PRD and its ADRs. Each
// document has its own approval, and the steps show where the feature is.
module('Acceptance | the flow of a feature (design A)', function (hooks) {
  setupApplicationTest(hooks)

  test('a feature goes from its idea to its PRD and its ADR, one approval for each document', async function () {
    const host = fakeHost()
    host.foreman = fakeForeman()
    await startKiln(this.owner, host)
    await visit('/interviews')
    const list = new InterviewsHarness(ember())
    await list.fillText(LINE)
    await list.start()

    const feature = new FeatureHarness(ember())
    const docs = new FeatureDocumentsHarness(ember())
    const chat = new ChatHarness(ember())
    const sidebar = new SidebarHarness(ember())
    // A1 and A2: the idea interview runs, and no document is there yet.
    await feature.steps.should.eql([
      '1 Idea (now)',
      '2 PRD (later)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
    await docs.tabs.should.eql(['Idea Not started', 'PRD Not started', 'ADRs Not started'])
    await feature.next.should.equal('')
    await sidebar.features.should.eql([`${LINE} Idea`])
    await lastBody(chat).should.equal(INTERVIEW_QUESTION)
    await feature.hasQuestion.should.equal(false)

    // A3: the idea waits for an approval, then it is approved.
    await chat.composer.write('The row keeps its place.')
    await docs.tabs.should.eql(['Idea Waits for you', 'PRD Not started', 'ADRs Not started'])
    await feature.approve()
    await docs.tabs.should.eql(['Idea Approved', 'PRD Not started', 'ADRs Not started'])
    await docs.paths.should.eql([INTERVIEW_DRAFT_PATH])
    await feature.steps.should.eql([
      '✓ Idea (done)',
      '2 PRD (later)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
    await a11yAuditChecked()

    // A4: the PRD interview starts from the idea page, in the same repo folder.
    await feature.next.should.equal('Start the PRD interview')
    await feature.startNext()
    await feature.steps.should.eql([
      '✓ Idea (done)',
      '2 PRD (now)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
    await value(async () => (await chat.thread.bodies())[0]).should.equal(
      `/skillsaw:prd ${INTERVIEW_DRAFT_PATH}`,
    )
    await lastBody(chat).should.contain(INTERVIEW_PRD_QUESTION)

    // A4: the question of Foreman is a card with its reason and its choices.
    const question = new InterviewQuestionHarness(ember())
    await question.prompt.should.equal(INTERVIEW_PRD_QUESTION)
    await question.why.should.equal(`Why I ask: ${INTERVIEW_PRD_WHY}`)
    await question.place.should.equal(INTERVIEW_PRD_COUNT)
    await question.choices.should.eql(
      INTERVIEW_PRD_CHOICES.map((choice, index) => `${index + 1} ${choice}`),
    )
    await a11yAuditChecked()

    // A5: the number key of a choice is the answer. The PRD and its ADR have one approval each.
    await question.press('2')
    await feature.hasQuestion.should.equal(false)
    await value(async () => (await chat.thread.bodies()).at(-2)).should.equal(
      INTERVIEW_PRD_CHOICES[1],
    )
    await docs.tabs.should.eql(['Idea Approved', 'PRD Waits for you', 'ADRs Not started'])
    await feature.approve()
    await docs.tabs.should.eql(['Idea Approved', 'PRD Approved', 'ADRs Waits for you'])
    await feature.approve()
    await docs.tabs.should.eql(['Idea Approved', 'PRD Approved', 'ADRs 1 of 1'])
    await docs.openTab('ADRs')
    await docs.paths.should.eql([INTERVIEW_ADR_PATH])

    // A6: the feature is ready for the stack.
    await feature.steps.should.eql([
      '✓ Idea (done)',
      '✓ PRD (done)',
      '✓ ADRs (done)',
      '4 Stack (now)',
    ])
    await sidebar.features.should.eql([`${LINE} Ready`])
    await feature.openStep('Stack')
    await feature.documents.should.eql([
      `Idea ${INTERVIEW_DRAFT_PATH} Approved`,
      `PRD ${INTERVIEW_PRD_PATH} Approved`,
      `ADR ${INTERVIEW_ADR_PATH} Approved`,
    ])
    await feature.sessions.should.eql(['Idea interview', 'PRD interview'])
    await a11yAuditChecked()

    // Each interview stays: the Idea step shows its questions and answers again.
    await feature.openStep('Idea')
    await value(async () => (await chat.thread.bodies())[0]).should.equal(`/skillsaw:idea ${LINE}`)
  })

  test('a feature can start from one decision, and then has only an ADR', async function () {
    const host = fakeHost()
    host.foreman = fakeForeman()
    await startKiln(this.owner, host)
    await visit('/interviews')
    const list = new InterviewsHarness(ember())
    await list.pickKind('ADR')
    await list.fillText('The size of the row window')
    await list.start()

    await new FeatureHarness(ember()).steps.should.eql([
      '1 Idea (later)',
      '2 PRD (later)',
      '3 ADRs (now)',
      '4 Stack (later)',
    ])
  })

  test('another feature opens at the tab of its own last document', async function () {
    const host = fakeHost()
    host.foreman = fakeForeman()
    await startKiln(this.owner, host)
    await visit('/interviews')
    const list = new InterviewsHarness(ember())
    await list.fillText(LINE)
    await list.start()
    await new ChatHarness(ember()).composer.write('The row keeps its place.')
    await new FeatureHarness(ember()).approve()
    await visit('/interviews')
    await list.fillText('Sticky heads')
    await list.start()
    const docs = new FeatureDocumentsHarness(ember())
    await docs.openTab('ADRs')
    await docs.paths.should.eql([])

    const { list: features } = this.owner.lookup('service:interviews') as InterviewsService
    await visit(`/interview/${features.at(-1)!.id}`)

    await docs.paths.should.eql([INTERVIEW_DRAFT_PATH])
    await a11yAuditChecked()
  })

  // Features on disk: Kiln keeps a feature and its approved documents for the next start. The
  // chat of an interview does not come back, because its agent stopped with Kiln.
  test('a feature and its approved documents stay after a restart of Kiln', async function () {
    const host = fakeHost()
    host.foreman = fakeForeman()
    await startKiln(this.owner, host)
    await visit('/interviews')
    const list = new InterviewsHarness(ember())
    await list.fillText(LINE)
    await list.start()
    await new ChatHarness(ember()).composer.write('The row keeps its place.')
    const feature = new FeatureHarness(ember())
    const docs = new FeatureDocumentsHarness(ember())
    await feature.approve()
    await docs.tabs.should.eql(['Idea Approved', 'PRD Not started', 'ADRs Not started'])

    // A restart: the service reads the features again from the storage.
    const [kept] = (this.owner.lookup('service:interviews') as InterviewsService).restore()
    await visit(`/interview/${kept!.id}`)

    await new SidebarHarness(ember()).features.should.eql([`${LINE} Idea`])
    await feature.steps.should.eql([
      '✓ Idea (done)',
      '2 PRD (later)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
    await docs.tabs.should.eql(['Idea Approved', 'PRD Not started', 'ADRs Not started'])
    await docs.paths.should.eql([INTERVIEW_DRAFT_PATH])
    await feature.documents.should.eql([`Idea ${INTERVIEW_DRAFT_PATH} Approved`])
    await feature.sessions.should.eql([])
    await a11yAuditChecked()

    // The PRD interview can start from the idea page that Kiln kept.
    await feature.startNext()
    await feature.steps.should.eql([
      '✓ Idea (done)',
      '2 PRD (now)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
  })

  test('a document that waits for an approval does not stay after a restart', async function () {
    const host = fakeHost()
    host.foreman = fakeForeman()
    await startKiln(this.owner, host)
    await visit('/interviews')
    const list = new InterviewsHarness(ember())
    await list.fillText(LINE)
    await list.start()
    await new ChatHarness(ember()).composer.write('The row keeps its place.')
    const docs = new FeatureDocumentsHarness(ember())
    await docs.tabs.should.eql(['Idea Waits for you', 'PRD Not started', 'ADRs Not started'])

    const [kept] = (this.owner.lookup('service:interviews') as InterviewsService).restore()
    await visit(`/interview/${kept!.id}`)

    await docs.tabs.should.eql(['Idea Not started', 'PRD Not started', 'ADRs Not started'])
  })
})
