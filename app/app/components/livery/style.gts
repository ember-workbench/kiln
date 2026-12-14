import Component from '@glimmer/component'
import { service } from '@ember/service'
import { modifier } from 'ember-modifier'
import type LiveryService from 'kiln/services/livery'

/** Sets the window title while the element is on the page, and puts the old title back after. */
const windowTitle = modifier((_element: Element, [title]: [string]) => {
  const before = document.title
  document.title = title
  return () => {
    document.title = before
  }
})

/**
 * Puts the livery on the page: the two values of app.css (TP-6) and the dark accent, and the
 * window title. The values are hex colours (the livery value refuses all else), so the style
 * text has nothing but colours. The style goes with the app, so a test leaves no livery behind.
 */
export default class LiveryStyle extends Component {
  @service declare livery: LiveryService

  get css(): string {
    const { accent, accentDark, paper } = this.livery.livery
    const dark = accentDark ?? `color-mix(in oklab, ${accent} 62%, #fff)`
    return `:root { --livery-accent: ${accent}; --livery-paper: ${paper}; --livery-accent-dark: ${dark}; }`
  }

  <template>
    <style data-kiln-livery>{{this.css}}</style>
    <span hidden {{windowTitle this.livery.livery.name}}></span>
  </template>
}
