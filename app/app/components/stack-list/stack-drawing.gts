import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import {
  ChecksSignal,
  GroupKind,
  RestackSignal,
  ReviewSignal,
  StateSignal,
  type Group,
  type Member,
} from '@kiln/stacks'
import { prModels } from './text.ts'

/** The words of a box, and its look: `draft`, `fail`, `restack`, `ready` or `wait`. */
export interface BoxState {
  look: string
  word: string
}

/**
 * What a pull request of the drawing waits for: the worst first. The first restack after a merge
 * says "Restack next".
 */
export function boxOf({ signals, green }: Member, group: Group): BoxState {
  if (signals.checks === ChecksSignal.Fail) return { look: 'fail', word: signals.checks.word }
  if (signals.review === ReviewSignal.Changes) return { look: 'fail', word: signals.review.word }
  if (signals.state === StateSignal.Conflict) return { look: 'fail', word: signals.state.word }
  if (signals.state === StateSignal.Draft) return { look: 'draft', word: signals.state.word }
  if (signals.restack === RestackSignal.Needed)
    return {
      look: 'restack',
      word: group.mergeLine === null ? signals.restack.word : 'Restack next',
    }
  if (green) return { look: 'ready', word: 'Ready to merge' }
  if (signals.checks === ChecksSignal.Running) return { look: 'wait', word: signals.checks.word }
  return { look: 'wait', word: signals.review.word }
}

const inStack = (group: Group) => group.kind !== GroupKind.Single

/**
 * The stack as a kiln load (the approved board of the app polish): a box for each pull request, top
 * first, joined down to the base branch. Each box says what its pull request waits for, and opens
 * it. Only the box that is ready to merge is filled.
 */
const StackDrawing: TOC<{ Args: { group: Group } }> = <template>
  <div class='kiln-drawing' data-joined={{if (inStack @group) 'true'}}>
    <ol class='kiln-drawing-boxes' aria-label='The stack, top first'>
      {{#each @group.members key='pr.id' as |member|}}
        {{#let (boxOf member @group) as |box|}}
          <li>
            <LinkTo
              @route='pr'
              @models={{prModels member.pr}}
              class='kiln-drawing-box'
              data-look={{box.look}}
              data-test-kiln-drawing-box
            ><span>#{{member.pr.number}}</span>
              <span class='kiln-drawing-word'>{{box.word}}</span></LinkTo>
          </li>
        {{/let}}
      {{/each}}
    </ol>
    {{#if (inStack @group)}}
      <p class='kiln-drawing-base' data-test-kiln-drawing-base><code>{{@group.base}}</code></p>
    {{/if}}
  </div>
</template>

export default StackDrawing
