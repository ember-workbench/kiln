import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { asBadge, asButton, Button } from '@ember-joinery/ember'
import type { Member } from '@kiln/stacks'
import LinkOut from 'kiln/components/stack-list/link-out'
import type StackListService from 'kiln/services/stack-list'
import type { Tile } from './rows.ts'

type PlanModels = [string, string, string] | null

interface MergeArgs {
  /** The bottom pull request, when it is ready to merge. */
  mergeable: Member | null
  /** True in the demo, which merges in its store. */
  merges: boolean
  busy: boolean
  merge: StackListService['merge']
}

const MergeAction: TOC<{ Args: MergeArgs & { mergeable: Member } }> = <template>
  {{#if @merges}}
    <Button
      disabled={{@busy}}
      data-test-kiln-stack-action
      data-test-kiln-stack-merge
      {{on 'click' (fn @merge @mergeable.pr)}}
    >Merge #{{@mergeable.pr.number}}</Button>
  {{else}}
    <LinkOut
      @url={{@mergeable.pr.url}}
      @text='Merge #{{@mergeable.pr.number}}'
      data-test-kiln-stack-action
      data-test-kiln-stack-merge
      {{asButton}}
    />
  {{/if}}
</template>

/** The actions of the toolbar: Refresh, Open on GitHub, and Merge for the bottom pull request. */
export const StackActions: TOC<{
  Args: MergeArgs & { refresh: () => void; topUrl: string | null }
}> = <template>
  <Button @variant='outline' data-test-kiln-stack-action {{on 'click' @refresh}}>Refresh</Button>
  {{#if @topUrl}}
    <LinkOut
      @url={{@topUrl}}
      @text='Open on GitHub'
      data-test-kiln-stack-action
      {{asButton variant='outline'}}
    />
  {{/if}}
  {{! Kiln plan WI-6 (the merge box) is not built: Merge opens the merge box of GitHub.
    Only the demo merges in its store (TP-9). The two look the same (board Main). }}
  {{#if @mergeable}}
    <MergeAction @mergeable={{@mergeable}} @merges={{@merges}} @busy={{@busy}} @merge={{@merge}} />
  {{/if}}
</template>

/** The chips under the name: the PRD, its issue, and the time of the last read. */
const StackChips: TOC<{
  Args: { models: PlanModels; prd: string | undefined; issue: string; updated: string }
}> = <template>
  <div class='kiln-stack-chips'>
    {{#if @models}}
      <LinkTo
        @route='plan'
        @models={{@models}}
        class='kiln-stack-prd-chip'
        data-test-kiln-stack-chip
        {{asBadge variant='secondary'}}
      >PRD · {{@prd}}</LinkTo>
    {{/if}}
    {{#if @issue}}
      <span
        class='kiln-stack-issue'
        data-test-kiln-stack-chip
        {{asBadge variant='outline'}}
      >{{@issue}}</span>
    {{/if}}
    {{#if @models}}
      <span>The name of the stack comes from its plan.</span>
    {{/if}}
    {{#if @updated}}
      <span aria-hidden='true'>·</span>
      <span>{{@updated}}</span>
    {{/if}}
  </div>
</template>

/** The name of the stack and its chips (board Main). */
export const StackHead: TOC<{
  Args: {
    overline: string
    base: string | undefined
    title: string
    models: PlanModels
    prd: string | undefined
    issue: string
    updated: string
  }
}> = <template>
  <header class='kiln-stack-head'>
    <div class='kiln-stack-name'>
      <p class='kiln-stack-overline' data-test-kiln-stack-overline>
        <span class='kiln-stack-overline-words'>{{@overline}}</span>
        {{#if @base}}<code>{{@base}}</code>{{/if}}
      </p>
      <h1 class='kiln-stack-title' data-test-kiln-stack-title>{{@title}}</h1>
      <StackChips @models={{@models}} @prd={{@prd}} @issue={{@issue}} @updated={{@updated}} />
    </div>
  </header>
</template>

const StackTile: TOC<{ Args: { tile: Tile; models: PlanModels } }> = <template>
  <li class='kiln-stack-tile' data-test-kiln-stack-tile>
    <span class='kiln-stack-tile-name' data-test-kiln-stack-tile-name>{{@tile.name}}</span>
    <span
      class='kiln-stack-tile-value {{if @tile.alert "kiln-stack-tile-alert"}}'
      data-test-kiln-stack-tile-value
    >{{@tile.value}}
      {{#if @tile.accent}}<span
          class='kiln-stack-tile-accent'
          data-tone={{@tile.tone}}
        >{{@tile.accent}}</span>{{/if}}</span>
    <span class='kiln-stack-tile-note'>
      <span data-test-kiln-stack-tile-note>{{@tile.note}}</span>
      {{#if @models}}
        {{#if @tile.link}}
          <LinkTo
            @route='plan'
            @models={{@models}}
            data-test-kiln-stack-tile-link
          >{{@tile.link}}</LinkTo>
        {{/if}}
      {{/if}}
    </span>
  </li>
</template>

/** The four tiles. The board draws them plain: a Joinery Card has a header and a body, too much here. */
export const StackTiles: TOC<{ Args: { tiles: Tile[]; models: PlanModels } }> = <template>
  <ul class='kiln-stack-tiles' aria-label='The stack at a glance'>
    {{#each @tiles as |tile|}}
      <StackTile @tile={{tile}} @models={{@models}} />
    {{/each}}
  </ul>
</template>
