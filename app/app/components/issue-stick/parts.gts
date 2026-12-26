import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Input, Label, NativeSelect } from '@ember-joinery/ember'
import type { StickItem } from '@kiln/tracker'

/** A value of a select: a number or a lane as text. */
const text = (value: number | string | null | undefined): string => String(value ?? '')

/** The head of the page, with "Undo my last edit". */
export const StickHead: TOC<{
  Args: { eyebrow: string; team: string; title: string; noUndo: boolean; onUndo: () => void }
}> = <template>
  <header class='kiln-issue-stick-head'>
    <div>
      <p class='kiln-operate-eyebrow' data-test-kiln-issue-stick-eyebrow>{{@eyebrow}}
        ·
        {{@team}}</p>
      <h1 class='kiln-title' data-test-kiln-issue-stick-title>{{@title}}</h1>
      <p class='kiln-muted'>The story stick of the issues: when what is left lands, and how the
        issues line up. Each assignee is a lane.</p>
    </div>
    <Button
      @variant='outline'
      @size='sm'
      disabled={{@noUndo}}
      {{on 'click' @onUndo}}
      data-test-kiln-issue-stick-undo
    >Undo my last edit</Button>
  </header>
</template>

/** The edits of the selected bar: its likely time, its lane and a blocker (FR-16). */
export const StickEdits: TOC<{
  Args: {
    item: StickItem
    median: string
    lanes: string[]
    blockers: string[]
    onType: (text: string) => void
    onMedian: (event: Event) => void
    onLeave: () => void
    onLane: (lane: string) => void
    onBlocker: (key: string) => void
  }
}> = <template>
  <div class='kiln-stick-edits' data-test-kiln-stick-edits>
    <div class='kiln-issue-point-field'>
      <Label for='kiln-stick-median'>Likely</Label>
      <Input
        id='kiln-stick-median'
        inputmode='decimal'
        placeholder='days'
        @value={{@median}}
        @onValueChange={{@onType}}
        {{on 'change' @onMedian}}
        {{on 'blur' @onLeave}}
      />
    </div>
    <div class='kiln-issue-point-field'>
      <Label for='kiln-stick-lane'>Lane</Label>
      <NativeSelect
        id='kiln-stick-lane'
        @value={{text @item.team}}
        @onValueChange={{@onLane}}
        as |s|
      >
        {{#each @lanes as |lane|}}
          <s.Option @value={{lane}}>{{lane}}</s.Option>
        {{/each}}
      </NativeSelect>
    </div>
    <div class='kiln-issue-point-field'>
      <Label for='kiln-stick-blocker'>Add a blocker</Label>
      <NativeSelect id='kiln-stick-blocker' @value='' @onValueChange={{@onBlocker}} as |s|>
        <s.Option @value=''>–</s.Option>
        {{#each @blockers as |other|}}
          <s.Option @value={{other}} data-test-kiln-stick-blocker-option>{{other}}</s.Option>
        {{/each}}
      </NativeSelect>
    </div>
  </div>
</template>
