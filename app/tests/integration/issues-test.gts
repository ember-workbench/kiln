import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { IssuesHarness } from '@kiln/test-support'
import IssuesPage from 'kiln/components/issues/index'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'

// The issues of a user in no team (Kiln Tracker WI-13): the page says how to join one.
module('Integration | the issues with no team (Tracker WI-13)', function (hooks) {
  setupRenderingTest(hooks)

  test('a user in no team sees how to join one', async function () {
    // The markup has no Kiln styles, so it gives its own colours to the contrast check of axe.
    await render(
      <template>
        <div style='color: #111; background: #fff'><IssuesPage /></div>
      </template>,
    )

    await new IssuesHarness(ember()).empty.should.equal(
      'You are in no team The issues come from the team rooms of the Kiln server. Ask an owner to add your GitHub login to a team.',
    )
    await a11yAuditChecked()
  })
})
