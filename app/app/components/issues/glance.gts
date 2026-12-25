import type { TOC } from '@ember/component/template-only'

/** The tiles of the Issues board. The ranges and the plan show with the flag tracker.forecast. */
export const Glance: TOC<{
  Args: {
    count: string
    note: string
    ranges?: { rate: string; target: string; note: string } | undefined
    plan: { big: string; note: string } | null
  }
}> = <template>
  <section aria-label='The team at a glance' class='kiln-issues-glance'>
    <section class='kiln-issues-tile' data-test-kiln-issues-glance>
      <h2 class='kiln-inspector-title'>In flight</h2>
      <p class='kiln-issues-big'>{{@count}}</p>
      <p class='kiln-issues-note'>{{@note}}</p>
    </section>
    {{#if @ranges}}
      <section class='kiln-issues-tile' data-test-kiln-issues-glance>
        <h2 class='kiln-inspector-title'>Ranges</h2>
        <p class='kiln-issues-big'>{{@ranges.rate}}
          <span class='kiln-issues-target'>{{@ranges.target}}</span></p>
        <p class='kiln-issues-note'>{{@ranges.note}}</p>
      </section>
      {{#if @plan}}
        <section class='kiln-issues-tile' data-test-kiln-issues-glance>
          <h2 class='kiln-inspector-title'>Plan</h2>
          <p class='kiln-issues-big'>{{@plan.big}}</p>
          <p class='kiln-issues-note'>{{@plan.note}}</p>
        </section>
      {{/if}}
    {{/if}}
  </section>
</template>
