// From Dovetail (test-app/tests/helpers). An axe audit that also fails when axe checked no node for color-contrast. An element over
// the cells (or no styles) makes axe report every node as incomplete, and then a plain audit
// passes with no contrast check at all.
import axe from 'axe-core'
import type { Result } from 'axe-core'

const contrastNodes = (results: Result[]) =>
  results.find(rule => rule.id === 'color-contrast')?.nodes.length ?? 0

/**
 * Waits until the CSS transitions and animations of the page end, so axe reads the final
 * colors. A theme change fades the colors, and a toast fades in from opacity 0: its timer has
 * no test waiter, so `settled()` does not wait for it. Animations with no end (a skeleton
 * shimmer, a spinner) are not waited for.
 */
async function motionDone() {
  await new Promise(resolve => requestAnimationFrame(resolve))
  const finite = document
    .getAnimations()
    .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
  await Promise.all(finite.map(animation => animation.finished.catch(() => undefined)))
}

/** The class of ember-qunit that shows the test container at the size of the window. */
const FULL_SCREEN = 'ember-testing-container-full-screen'

/**
 * The audit of the page. Behind a modal dialog the page is inert, and axe checks no text there:
 * give the content of the dialog as the context.
 *
 * Two things of the test page hide a dialog from axe, and a real page has neither:
 * - The dialog is fixed in the window, outside the small test container. For the audit, the
 *   container shows at the size of the window.
 * - The scroll lock of a modal sets `overflow: hidden` on `body`, and here `body` has no height,
 *   because its content is fixed. Axe then sees each text of the dialog as clipped. A real page
 *   gives that overflow to the window. For the audit, `body` has the height of the window.
 *
 * `text: false` is for a component that shows no text, such as a skeleton: each other rule runs, and
 * the audit fails when axe finds text after all.
 */
export async function a11yAuditChecked(
  context: string | Element = '#ember-testing',
  { text = true }: { text?: boolean } = {},
) {
  const container = document.getElementById('ember-testing-container')
  const grow = typeof context !== 'string' && container !== null
  const { minHeight } = document.body.style
  if (grow) {
    container.classList.add(FULL_SCREEN)
    document.body.style.minHeight = '100vh'
  }
  try {
    await audit(context, text)
  } finally {
    if (grow) {
      container.classList.remove(FULL_SCREEN)
      document.body.style.minHeight = minHeight
    }
  }
}

async function audit(context: string | Element, text: boolean) {
  await motionDone()
  const result = await axe.run(context)
  const violations = result.violations.flatMap(rule =>
    rule.nodes.map(node => `${rule.id}: ${node.target.join(' ')}: ${node.failureSummary ?? ''}`),
  )
  if (violations.length > 0) throw new Error(`axe violations:\n${violations.join('\n')}`)
  const checked = contrastNodes(result.passes) + contrastNodes(result.violations)
  if (!text) {
    const found = checked + contrastNodes(result.incomplete)
    if (found > 0) throw new Error(`axe found ${found} texts, and the test says that there is none`)
    return
  }
  if (checked === 0) {
    throw new Error(
      `axe checked no node for color-contrast (${contrastNodes(result.incomplete)} incomplete)`,
    )
  }
}
