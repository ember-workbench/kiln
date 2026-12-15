import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Breadcrumb, Button, Empty, Input, Label, NativeSelect } from '@ember-joinery/ember'
import {
  blockerChoices,
  parseDays,
  snapDays,
  withMedian,
  type PlaceMode,
  type StickItem,
} from '@kiln/tracker'
import {
  issueRows,
  issueStick,
  NO_ASSIGNEE,
  RelationKind,
  type IssueStick as IssueStickData,
} from '@kiln/tracker-docs'
import StickChart, { SCALE } from 'kiln/components/story-stick/chart'
import StickForecast from 'kiln/components/story-stick/forecast'
import { Flag, type StickView } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'

export interface IssueStickSignature {
  Args: {
    project: string | null
    cycle: string | null
    mode: PlaceMode
    lanes: number
    view: StickView
    selected: string | null
    onModeChange: (mode: PlaceMode) => void
    onLanesChange: (lanes: number) => void
    onViewChange: (view: StickView) => void
    onSelect: (id: string | null) => void
  }
}

/** A drag of the end of a bar shorter than this many px is a click. */
const DRAG_MIN = 4
/** The px at the end of a bar that start a drag of its end. */
const END_GRIP = 12

/** A value of a select: a number or a lane as text. */
const text = (value: number | string | null | undefined): string => String(value ?? '')

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

const barIdOf = (target: EventTarget | null): string | undefined =>
  target instanceof Element
    ? target.closest<HTMLElement>('[data-bar-id]')?.dataset['barId']
    : undefined

/**
 * The story stick over the issues of a project or a cycle (Kiln Tracker WI-16, FR-16), with the
 * forecast panel of the Plan board (FR-24, FR-25). Each assignee is a lane. A person edits a bar:
 *
 * - a drag of the end of a bar, or Shift+Arrow on a bar, sets the median to the next number of
 *   the scale;
 * - the panel sets the median, moves the issue to another lane (the assignee), and adds a blocker.
 *
 * Each edit goes through the writers of the team document, with the undo of the person (Mod+Z).
 */
export default class IssueStick extends Component<IssueStickSignature> {
  @service declare tracker: TrackerService
  @service declare flags: FlagsService

  /** The forecast in time and the range check (Tracker WI-23), behind tracker.forecast. */
  get forecastOn(): boolean {
    return this.flags.on(Flag.Forecast)
  }

  @cached
  get data(): IssueStickData | null {
    void this.tracker.revision
    const team = this.tracker.team
    return team ? issueStick(team, { project: this.args.project, cycle: this.args.cycle }) : null
  }

  get items(): StickItem[] {
    return this.data?.items ?? []
  }

  get teamKey(): string {
    return this.data?.team ?? ''
  }

  get eyebrow(): string {
    return this.args.project ? 'Project' : this.args.cycle ? 'Cycle' : 'All issues'
  }

  get title(): string {
    return this.args.project ?? this.args.cycle ?? this.teamKey
  }

  get label(): string {
    return `The story stick of ${this.title}`
  }

  /** The lanes that the panel offers: each assignee of the team, the person, and no one. */
  @cached
  get lanes(): string[] {
    void this.tracker.revision
    const team = this.tracker.team
    const people = new Set(team ? issueRows(team).flatMap(row => row.assignee ?? []) : [])
    if (this.tracker.source?.login) people.add(this.tracker.source.login)
    return [...[...people].sort(), NO_ASSIGNEE]
  }

  itemOf = (key: string | null): StickItem | undefined =>
    key === null ? undefined : this.items.find(item => item.id === key)

  choicesOf = (key: string): string[] => blockerChoices(this.items, key)

  /* The edits ---------------------------------------------------------------------------- */

  setMedian = (key: string, median: number): boolean => {
    const id = this.data?.ids[key]
    const issue = id ? this.tracker.team?.issue(id) : null
    if (!id || !issue || !Number.isFinite(median) || median <= 0) return false
    if (issue.estimate.median === median) return true
    return this.tracker.setEstimate(
      id,
      withMedian(issue.estimate, median),
      `the likely time of ${key}`,
    )
  }

  /** The text of the Likely field while the person types: the Input is controlled. */
  @tracked typing: { key: string; text: string } | null = null

  typeText = (key: string, text: string): void => {
    this.typing = { key, text }
  }

  endTyping = (): void => {
    this.typing = null
  }

  /** The likely time in the field of a bar: the typed text, else its days. */
  medianText = (key: string, median: number | null | undefined): string =>
    this.typing?.key === key ? this.typing.text : median == null ? '' : String(median)

  /** A typed likely time: days, or 6h, 2d or 1w (D2). Text that is not a time changes nothing. */
  typeMedian = (key: string, event: Event): void => {
    const days = parseDays((event.target as HTMLInputElement).value)
    this.typing = null
    if (days !== null) this.setMedian(key, days)
  }

  pickLane = (key: string, lane: string): void => {
    const id = this.data?.ids[key]
    if (!id) return
    const assignee = lane === NO_ASSIGNEE ? null : lane
    this.tracker.setField(id, 'assignee', assignee, `the lane of ${key}`)
  }

  addBlocker = (key: string, blocker: string): void => {
    const to = this.data?.ids[key]
    const from = this.data?.ids[blocker]
    if (!to || !from) return
    this.tracker.relate(from, RelationKind.Blocks, to, `a blocker of ${key}`)
  }

  pickBlocker = (key: string, value: string): void => {
    if (value) this.addBlocker(key, value)
  }

  /** A half day more or less than the likely time of the bar. */
  step = (key: string, by: 1 | -1): void => {
    const median = this.itemOf(key)?.estimate?.median
    if (median == null) return
    this.setMedian(key, snapDays(median + by / 2))
  }

  /** Shift+Arrow on a bar steps its median; Mod+Z and Mod+Shift+Z: undo and redo (FR-31). */
  onKey = (event: KeyboardEvent): void => {
    if (event.shiftKey && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      const key = barIdOf(event.target)
      if (!key) return
      event.preventDefault()
      this.step(key, event.key === 'ArrowRight' ? 1 : -1)
      return
    }
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
    if (isTyping(event.target)) return
    event.preventDefault()
    if (event.shiftKey) this.tracker.redo()
    else this.tracker.undo()
  }

  /**
   * The drag of the end of a bar (FR-16). LatticeTimeline has no drag, so the page reads the
   * pointer on the bar that Lattice draws: a press near its end, then a release. The px of the
   * move over the px of a day give the new length, on the nearest half day.
   */
  grab = (event: PointerEvent): void => {
    const bar = event.target instanceof Element ? event.target.closest('.lt-timeline-bar') : null
    const key = barIdOf(bar)
    const median = this.itemOf(key ?? null)?.estimate?.median
    if (!bar || !key || median == null) return
    if (bar.getBoundingClientRect().right - event.clientX > END_GRIP) return
    event.preventDefault()
    const from = event.clientX
    const stop = () => {
      document.removeEventListener('pointerup', release)
      document.removeEventListener('pointercancel', stop)
    }
    const release = (up: PointerEvent) => {
      stop()
      const moved = up.clientX - from
      if (Math.abs(moved) < DRAG_MIN) return
      this.setMedian(key, snapDays(median + moved / SCALE))
    }
    // A cancelled drag (a scroll, or a touch that the browser takes) changes nothing.
    document.addEventListener('pointerup', release)
    document.addEventListener('pointercancel', stop)
  }

  /** "Undo my last edit" has nothing to take back until the person makes an edit. */
  get noUndo(): boolean {
    return !this.tracker.canUndo
  }

  undo = (): void => {
    this.tracker.undo()
  }

  open = (key: string): void => {
    const id = this.data?.ids[key]
    if (id) this.tracker.select(id)
  }

  <template>
    {{! The page takes Mod+Z for the undo of this person, and Shift+Arrow on a bar. }}
    {{! template-lint-disable no-invalid-interactive }}
    <div class='kiln-page' data-test-kiln-issue-stick>
      <ShellToolbar><Breadcrumb class='kiln-crumbs' as |b|>
          <b.List>
            <b.Item><LinkTo @route='issues' {{b.link}}>Issues</LinkTo></b.Item>
            <b.Separator>/</b.Separator>
            <b.Item>{{this.teamKey}}</b.Item>
            <b.Separator>/</b.Separator>
            <b.Item><b.Page>{{this.title}}</b.Page></b.Item>
          </b.List>
        </Breadcrumb></ShellToolbar>
      <section class='kiln-issue-stick' {{on 'keydown' this.onKey}}>

        <header class='kiln-issue-stick-head'>
          <div>
            <p class='kiln-operate-eyebrow' data-test-kiln-issue-stick-eyebrow>{{this.eyebrow}}
              ·
              {{this.teamKey}}</p>
            <h1 class='kiln-title' data-test-kiln-issue-stick-title>{{this.title}}</h1>
            <p class='kiln-muted'>The story stick of the issues: when what is left lands, and how
              the issues line up. Each assignee is a lane.</p>
          </div>
          <Button
            @variant='outline'
            @size='sm'
            disabled={{this.noUndo}}
            {{on 'click' this.undo}}
            data-test-kiln-issue-stick-undo
          >Undo my last edit</Button>
        </header>

        {{#if this.tracker.error}}
          <p class='kiln-issue-problem' role='alert' data-test-kiln-issue-stick-error>
            {{this.tracker.error}}
          </p>
        {{/if}}

        {{#if this.items.length}}
          {{! The drag of the end of a bar: see grab. }}
          <div
            class='kiln-stick kiln-issue-stick-chart'
            data-test-kiln-stick
            {{on 'pointerdown' this.grab}}
          >
            <StickChart
              @items={{this.items}}
              @label={{this.label}}
              @mode={{@mode}}
              @lanes={{@lanes}}
              @view={{@view}}
              @selected={{@selected}}
              @onModeChange={{@onModeChange}}
              @onLanesChange={{@onLanesChange}}
              @onViewChange={{@onViewChange}}
              @onSelect={{@onSelect}}
            >
              <:before as |request|>
                {{#if this.data}}
                  <StickForecast
                    @request={{request}}
                    @history={{this.data.history}}
                    @tally={{this.data.tally}}
                    @team={{this.teamKey}}
                    @inTime={{this.forecastOn}}
                  />
                {{/if}}
                <div class='kiln-forecast-head'>
                  <h2 class='kiln-section-title'>Story stick</h2>
                  <span class='kiln-muted'>Drag the end of a bar, or press Shift and an arrow key on
                    a bar, to change its likely time.</span>
                </div>
              </:before>
              <:panel as |key|>
                {{#let (this.itemOf key) as |item|}}
                  {{#if item}}
                    <div class='kiln-stick-edits' data-test-kiln-stick-edits>
                      <div class='kiln-issue-point-field'>
                        <Label for='kiln-stick-median'>Likely</Label>
                        <Input
                          id='kiln-stick-median'
                          inputmode='decimal'
                          placeholder='days'
                          @value={{this.medianText item.id item.estimate.median}}
                          @onValueChange={{fn this.typeText item.id}}
                          {{on 'change' (fn this.typeMedian item.id)}}
                          {{on 'blur' this.endTyping}}
                        />
                      </div>
                      <div class='kiln-issue-point-field'>
                        <Label for='kiln-stick-lane'>Lane</Label>
                        <NativeSelect
                          id='kiln-stick-lane'
                          @value={{text item.team}}
                          @onValueChange={{fn this.pickLane item.id}}
                          as |s|
                        >
                          {{#each this.lanes as |lane|}}
                            <s.Option @value={{lane}}>{{lane}}</s.Option>
                          {{/each}}
                        </NativeSelect>
                      </div>
                      <div class='kiln-issue-point-field'>
                        <Label for='kiln-stick-blocker'>Add a blocker</Label>
                        <NativeSelect
                          id='kiln-stick-blocker'
                          @value=''
                          @onValueChange={{fn this.pickBlocker item.id}}
                          as |s|
                        >
                          <s.Option @value=''>–</s.Option>
                          {{#each (this.choicesOf item.id) as |other|}}
                            <s.Option
                              @value={{other}}
                              data-test-kiln-stick-blocker-option
                            >{{other}}</s.Option>
                          {{/each}}
                        </NativeSelect>
                      </div>
                    </div>
                    <LinkTo @route='issues' {{on 'click' (fn this.open item.id)}}>Open the issue in
                      Issues</LinkTo>
                  {{/if}}
                {{/let}}
              </:panel>
            </StickChart>
          </div>
        {{else if this.data}}
          <Empty class='kiln-empty' data-test-kiln-issue-stick-empty as |e|>
            <e.Header>
              <e.Title>No issue to place</e.Title>
              <e.Description>{{this.teamKey}} has no open issue in {{this.title}}.</e.Description>
            </e.Header>
          </Empty>
        {{/if}}
      </section>
    </div>
  </template>
}
