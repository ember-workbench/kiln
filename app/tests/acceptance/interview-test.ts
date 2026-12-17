import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ApprovalHarness, ChatHarness } from '@foreman-ts/test-support'
import { fakeForeman, INTERVIEW_DRAFT_PATH, INTERVIEW_QUESTION } from '@kiln/host'
import { InterviewDraftHarness, InterviewsHarness, ShellHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'

const LINE = 'Virtual scroll for long lists'
const ANSWER = 'The row keeps its place.'

/** The text of each turn. A turn with a tool call has two paragraphs: one line here. */
const bodies = (chat: ChatHarness) =>
  value(async () => (await chat.thread.bodies()).map(body => body.replace(/\s+/g, ' ').trim()))

/** Starts the idea interview, and answers the question of Foreman: the write then waits. */
async function answerForeman(owner: Parameters<typeof startKiln>[0]) {
  const host = fakeHost()
  host.foreman = fakeForeman()
  await startKiln(owner, host)
  await visit('/interviews')
  const page = new InterviewsHarness(ember())
  await page.fillText(LINE)
  await page.start()
  const chat = new ChatHarness(ember())
  await chat.thread.bodies.should.eql([`/skillsaw:idea ${LINE}`, INTERVIEW_QUESTION])
  return chat
}

// The interview screen (plan "Kiln, pared down", K-6): the chat, the approval of a write, and the
// draft page in the inspector.
module('Acceptance | the interview screen (K-6)', function (hooks) {
  setupApplicationTest(hooks)

  test('the write of the page waits for an approval, and the inspector shows the page first', async function () {
    const chat = await answerForeman(this.owner)
    const draft = new InterviewDraftHarness(ember())
    await new ShellHarness(ember()).inspectorLabel.should.equal('The page so far')
    await draft.note.should.equal(
      'Foreman has no page yet. The page shows here before Foreman writes it to the repo.',
    )

    await chat.composer.write(ANSWER)
    const approval = new ApprovalHarness(ember())
    await approval.prompt.should.equal('Run Write?')

    await draft.note.should.equal('')
    await draft.path.should.equal(INTERVIEW_DRAFT_PATH)
    await draft.doc.should.match(/<h1>Virtual scroll for long lists<\/h1>/)
    // The page of an agent is untrusted HTML: the frame runs no script, and gets none.
    await draft.doc.should.not.match(/<script/)
    await draft.sandbox.should.equal('')
    await a11yAuditChecked()

    await approval.approve()
    await bodies(chat).should.eql([
      `/skillsaw:idea ${LINE}`,
      INTERVIEW_QUESTION,
      ANSWER,
      'I have what the page needs. The idea page is in the repo.',
    ])
  })

  test('after a denial, Foreman does not write the page', async function () {
    const chat = await answerForeman(this.owner)

    await chat.composer.write(ANSWER)
    await new ApprovalHarness(ember()).deny()

    await bodies(chat).should.eql([
      `/skillsaw:idea ${LINE}`,
      INTERVIEW_QUESTION,
      ANSWER,
      'I have what the page needs. I did not write the page.',
    ])
  })
})
