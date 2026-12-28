import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { htmlSafe, type SafeString } from '@ember/template'
import { LatticeBoard, LatticeList } from '@ember-lattice/ember'
import { modifier } from 'ember-modifier'
import type { IssueRow } from '@kiln/tracker-docs'
import IssueLine, { IssueCard } from './issue-line.gts'

const eq = (a: unknown, b: unknown) => a === b
const idOf = (row: IssueRow) => row.id
const keyOf = (row: IssueRow) => `${row.display} ${row.title}`
const laneOf = (row: IssueRow) => row.state
const laneCount = (lanes: readonly string[]) => htmlSafe(`--kiln-board-lane-count: ${lanes.length}`)

type PeersOn = (id: string) => string[]

/**
 * Tells a screen reader which card is the open issue.
 * shortcut: the board of Lattice 1.6.0 has no `@selection`, so each option says "not selected". Use
 * the argument when a release has it.
 */
const selectedOption = modifier((card: Element, [isOpen]: [boolean]) => {
  card.closest('[role="option"]')?.setAttribute('aria-selected', String(isOpen))
})

/** Enter on a card opens its issue: the board keeps Space for a move. */
const openOnEnter = (open: (id: string) => void, event: KeyboardEvent) => {
  if (event.key !== 'Enter' || !(event.target instanceof HTMLElement)) return
  const id = event.target.closest<HTMLElement>('[data-item-id]')?.dataset['itemId']
  if (id) open(id)
}

/** A group of the list: its issues, its note, and the height of its rows. */
export interface Group {
  key: string
  name: string
  rows: IssueRow[]
  note: string
  style: SafeString
}

/** A group of the list. */
const IssueGroup: TOC<{
  Args: {
    group: Group
    selection: ReadonlySet<string>
    onSelection: (selection: Set<string>) => void
    peersOn: PeersOn
  }
}> = <template>
  <section class='kiln-issues-group'>
    <h2 class='kiln-issues-h2' data-test-kiln-issues-group>{{@group.name}}
      <span class='kiln-muted'>{{@group.note}}</span></h2>
    <div class='kiln-issues-list' style={{@group.style}}>
      <LatticeList
        @items={{@group.rows}}
        @label={{@group.name}}
        @role='listbox'
        @getItemId={{idOf}}
        @estimateSize={{45}}
        @selection={{@selection}}
        @onSelectionChange={{@onSelection}}
        as |row|
      >
        <IssueLine @row={{row}} @peers={{@peersOn row.id}} />
      </LatticeList>
    </div>
  </section>
</template>

/** The list: a group for each state, or for each value of the field that the view groups by. */
export const IssueGroups: TOC<{
  Args: {
    groups: Group[]
    selection: ReadonlySet<string>
    onSelection: (selection: Set<string>) => void
    peersOn: PeersOn
  }
}> = <template>
  {{#each @groups key='key' as |group|}}
    <IssueGroup
      @group={{group}}
      @selection={{@selection}}
      @onSelection={{@onSelection}}
      @peersOn={{@peersOn}}
    />
  {{/each}}
</template>

/** A move of a card, as the board of Lattice gives it. */
export type OnMove = (
  row: IssueRow,
  toLane: string,
  toIndex: number,
  ...from: [fromLane?: string, toSwimlane?: string, fromSwimlane?: string]
) => Promise<void>

/**
 * The issues by state. A click selects an issue: the board has no selection of its own.
 *
 * The look and the motion are those of the board of Inlay (`packages/ember/src/board.css` on its
 * main branch), in the livery of Kiln: `.kiln-issues-board` in app.css.
 * shortcut: Kiln has a copy of these styles. The released @inlay-ts/ember (0.13.0) has the old
 * board, and its card has no place for a priority, a key and an estimate. Use the package when a
 * release has the new board and a card with those parts.
 */
export const IssueBoard: TOC<{
  Args: {
    rows: IssueRow[]
    lanes: string[]
    laneLabel: (lane: string) => string
    swimlanes: string[] | undefined
    swimlaneOf: (row: IssueRow) => string
    swimlaneLabel: (key: string) => string
    open: string | undefined
    onMove: OnMove
    onSelect: (id: string) => void
    peersOn: PeersOn
  }
}> = <template>
  {{! Enter on a card opens the issue; the board itself keeps Space and the arrows. }}
  {{! template-lint-disable no-invalid-interactive }}
  <div
    class='kiln-issues-board'
    style={{laneCount @lanes}}
    {{on 'keydown' (fn openOnEnter @onSelect)}}
  >
    <LatticeBoard
      @items={{@rows}}
      @label='Board of the issues by state'
      @lanes={{@lanes}}
      @laneOf={{laneOf}}
      @laneLabel={{@laneLabel}}
      @swimlanes={{@swimlanes}}
      @swimlaneOf={{@swimlaneOf}}
      @swimlaneLabel={{@swimlaneLabel}}
      @getItemId={{idOf}}
      @cardLabel={{keyOf}}
      @onMove={{@onMove}}
      @headingLevel={{2}}
      @dropPlace='gap'
      @estimateSize={{94}}
      as |row|
    >
      {{! A click selects the issue; the board has no selection of its own. }}
      <IssueCard
        @row={{row}}
        @peers={{@peersOn row.id}}
        data-selected={{if (eq row.id @open) 'true' 'false'}}
        {{selectedOption (eq row.id @open)}}
        {{on 'click' (fn @onSelect row.id)}}
      />
    </LatticeBoard>
  </div>
</template>
