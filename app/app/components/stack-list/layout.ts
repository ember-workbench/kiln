import { modifier } from 'ember-modifier'
import { waitForPromise } from '@ember/test-waiters'
import { FrameLayout, Layout } from 'kiln/enums'

/** Under this width of the window, in CSS px, Kiln shows the phone layout (FR-24). */
export const PHONE_MAX = 600

/** The layout of the list for a width of the shell. */
export const layoutFor = (width: number): Layout => (width < PHONE_MAX ? Layout.Phone : Layout.Wide)

/** From this width in CSS px, the PR frame has the desktop layout: the page and the inspector. */
export const PANES_MAX = 1024

/** The layout of the PR frame for a width of the shell (FrameLayout). */
export const frameLayoutFor = (width: number): FrameLayout =>
  width < PHONE_MAX
    ? FrameLayout.Phone
    : width < PANES_MAX
      ? FrameLayout.Panes
      : FrameLayout.Desktop

/**
 * Reports the width of the Kiln shell around the element, and each change of it. The shell is
 * the width of the window in the app; a story or a test can give it another width. The report
 * waits for the next frame: a new layout in the callback of the observer can change the size of
 * the shell again, and the browser then reports a loop.
 */
export const watchWidth = modifier((element: HTMLElement, [report]: [(width: number) => void]) => {
  const target = element.closest<HTMLElement>('.kiln-shell') ?? element
  let frame = 0
  // The waiter of the frame: a teardown must end it, or a test waits for it for ever.
  let finish: (() => void) | undefined
  const schedule = () => {
    if (frame !== 0) return
    void waitForPromise(
      new Promise<void>(done => {
        finish = done
        frame = requestAnimationFrame(() => {
          frame = 0
          finish = undefined
          report(target.clientWidth)
          done()
        })
      }),
    )
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(target)
  // The first report at once: the observer reports later, and a test must wait for the layout.
  schedule()
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    finish?.()
  }
})
