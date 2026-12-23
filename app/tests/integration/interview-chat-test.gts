import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ChatSession } from '@foreman-ts/ember'
import { ChatHarness, FakeChatConnection } from '@foreman-ts/test-support'
import InterviewChat from 'kiln/components/interviews/chat'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'

// The interview screen (plan "Kiln, pared down", K-6): the Foreman chat in Kiln. The tests use
// the fake connection of Foreman, so no server and no agent start.
module('Integration | the interview chat (K-6)', function (hooks) {
  setupRenderingTest(hooks)

  const sessionOf = (fake: FakeChatConnection) =>
    new ChatSession({
      id: 's1',
      user: { id: 'joegaudet', name: 'Joe' },
      connection: fake,
      agents: [{ id: 'foreman', name: 'Foreman' }],
    }).start()

  test('shows the question of Foreman after the answer of the user', async function () {
    const fake = new FakeChatConnection({ session: 's1', settle: settled })
    const session = sessionOf(fake)
    await render(<template><InterviewChat @session={{session}} /></template>)

    const chat = new ChatHarness(ember())
    await chat.composer.write('The Lattice grid only.')
    await fake.userTurn({ id: 'u1', by: 'joegaudet', text: 'The Lattice grid only.' })
    await fake.answer({
      id: 'a1',
      by: 'foreman',
      parent: 'u1',
      text: 'How many rows must a list show?',
    })

    await chat.thread.bodies.should.eql([
      'The Lattice grid only.',
      'How many rows must a list show?',
    ])
    await a11yAuditChecked()
    session.stop()
  })
})
