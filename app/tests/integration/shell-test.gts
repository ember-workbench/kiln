import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { AppShellHarness, POSTURE_INPUTS, setupDevicePosture } from '@ember-joinery/test-support'
import { ShellHarness } from '@kiln/test-support'
import ShellFrame from 'kiln/components/shell/frame'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

// The inspector of a page (TP-1, board Main): the page renders it, and the shell shows it as the
// last pane, outside the centre. The button of the toolbar hides and shows it.
module('Integration | the panes of the shell', function (hooks) {
  setupRenderingTest(hooks)

  test('the inspector of a page is the pane after the centre, and the toolbar button hides it', async function () {
    await render(
      <template>
        <ShellFrame>
          <ShellToolbar @inspector={{true}}><h1 data-test-kiln-title>Stacks</h1></ShellToolbar>
          <p>The list</p>
          <ShellInspector @label='Inspector' @width={{340}} @hideable={{true}}><p>Stack #12</p></ShellInspector>
        </ShellFrame>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.inspectorShown.should.equal(true)
    await shell.inspectorLabel.should.equal('Inspector')
    await shell.inspectorPressed.should.equal('true')
    const panes = await shell.panes()
    await value(() => panes.inspector.width).should.equal(340)
    await value(() => panes.inspector.x).should.equal(panes.main.x + panes.main.width)
    await a11yAuditChecked()

    await shell.toggleInspector()
    await shell.inspectorShown.should.equal(false)
    await shell.inspectorPressed.should.equal('false')
    await shell.toggleInspector()
    await shell.inspectorShown.should.equal(true)
  })

  test('a page with no inspector has no inspector button', async function () {
    await render(
      <template>
        <ShellFrame>
          <ShellToolbar><h1 data-test-kiln-title>Plans</h1></ShellToolbar>
        </ShellFrame>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.inspectorPressed.should.equal(null)
    await shell.inspectorShown.should.equal(false)
    await shell.toolbar.should.equal('Plans')
    await a11yAuditChecked()
  })

  // Only board Main has the inspector button: a pane that it does not hide stays.
  test('the button does not hide an inspector that is not hideable', async function () {
    await render(
      <template>
        <ShellFrame>
          <ShellToolbar @inspector={{true}}><h1 data-test-kiln-title>Issues</h1></ShellToolbar>
          <ShellInspector @label='Issue'><p>HAR-62</p></ShellInspector>
        </ShellFrame>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.toggleInspector()
    await shell.inspectorShown.should.equal(true)
    await a11yAuditChecked()
  })
})

// Kiln has its own toolbar, so the Joinery shell renders no toolbar rail and keeps its layout, on
// a phone and in the system strip of the iPhone Duo too.
module('Integration | the shell on a device with a Joinery rail', function (hooks) {
  setupRenderingTest(hooks)
  const posture = setupDevicePosture(hooks, POSTURE_INPUTS.phone)

  test('the shell has no Joinery toolbar', async function () {
    await render(
      <template>
        <ShellFrame>
          <ShellToolbar><h1 data-test-kiln-title>Plans</h1></ShellToolbar>
        </ShellFrame>
      </template>,
    )
    const shell = new AppShellHarness()
    await value(() => shell.hasShellToolbar).should.be.false()

    posture.set(POSTURE_INPUTS.closedPortrait)
    await settled()
    await value(() => shell.hasShellToolbar).should.be.false()
  })
})
