import type { TOC } from '@ember/component/template-only'
import { GroupKind, type Group, type Member } from '@kiln/stacks'
import { laneNodeOf } from './lane.ts'

/**
 * The part of the rail that a row draws: the `top`, a `middle` or the `base` of a stack, the `only`
 * pull request of a stack, or `alone` for a pull request in no stack.
 */
export function railPlaceOf(member: Member, group: Group): string {
  if (group.kind === GroupKind.Single) return 'alone'
  const at = group.members.indexOf(member)
  if (group.members.length === 1) return 'only'
  return at === 0 ? 'top' : at === group.members.length - 1 ? 'base' : 'middle'
}

/**
 * The rail of a stack (the approved board of the app polish): each row draws its part, joined down
 * to the base branch. The node is the next step of the pull request: ready to merge is filled, and
 * the others are rings. The words of the row say the same, so the rail is hidden from the reader.
 */
const Rail: TOC<{ Args: { member: Member; group: Group } }> = <template>
  {{#let (laneNodeOf @member) as |node|}}
    <span
      class='kiln-rail'
      data-node={{node.value}}
      data-place={{railPlaceOf @member @group}}
      aria-hidden='true'
      data-test-kiln-rail
    ></span>
  {{/let}}
</template>

export default Rail
