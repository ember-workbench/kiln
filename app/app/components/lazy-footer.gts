import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type { ComponentLike } from '@glint/template'

/**
 * The Workbench footer (FR-21) loads after the start of the page, so the scripts of the page stay
 * in NFR-1: Lattice 1.4.0 of main made them larger. The footer is under the content, and the kit
 * writes `workbench-footer.gts`, so this wrapper loads it and does not change it.
 */
export default class LazyFooter extends Component {
  @tracked Footer: ComponentLike | null = null

  constructor(owner: Owner, args: object) {
    super(owner, args)
    void waitForPromise(
      import('kiln/components/workbench-footer').then(module => {
        if (!this.isDestroying) this.Footer = module.default
      }),
    )
  }

  <template>
    {{#if this.Footer}}
      <this.Footer />
    {{/if}}
  </template>
}
