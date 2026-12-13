import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Badge, Button, Card, Icon, Tabs } from '@ember-joinery/ember'
import { ArrowRight, Play } from 'lucide'
import type { InsightRow } from '@kiln/stacks'
import type ClipboardService from 'kiln/services/clipboard'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'
import GroupCard from './group-card.gts'
import { RUN_ARGS, runCommand, tilesOf } from './text.ts'

const STEPS = [
  {
    title: 'Find the group.',
    text: 'A finding comes back in 3 pull requests or more, from 2 branches or more, in 60 days.',
  },
  {
    title: 'Pick the first kind that fits.',
    text: 'A program finds it: a check. The team accepts it: a review guide line. No program finds it: a rule. The fix has many steps: a skill.',
  },
  {
    title: 'Open one pull request.',
    text: 'Each run opens one, and 3 stay open at most. A check must flag each evidence line and find no new hits on main.',
  },
  {
    title: 'Measure after the merge.',
    text: 'Kiln counts the group in the 10 polished pull requests before and the 10 after. Until 10 exist, it shows "1 of 6 so far".',
  },
]
const KINDS = ['Check', 'Review guide line', 'Rule', 'Skill']
const isFirst = (index: number) => index === 0

/**
 * The Coder insights screen of one repo (FR-23 of the ladders and insights PRD, board
 * InsightsCoder of the design canvas): the tabs of the Insights area, three tiles, the run bar,
 * one card for each group, and the steps that make a group a fix.
 */
export default class CoderInsights extends Component<{ Args: { repo: string } }> {
  @service declare host: HostService
  @service declare clipboard: ClipboardService
  @service('stack-list') declare stackList: StackListService

  get rows(): InsightRow[] {
    return this.stackList.insightsOf(this.args.repo)
  }

  get models(): string[] {
    return this.args.repo.split('/')
  }

  /** For example "ember-workbench/harnessed · TEAM HAR": the team is the space of the tracker. */
  get overline(): string {
    const links = this.stackList.repoLinks.get(this.args.repo)
    const space = links?.state === 'ok' ? links.docs.links?.tracker?.space : undefined
    return space ? `${this.args.repo} · TEAM ${space}` : this.args.repo
  }

  get tiles() {
    return tilesOf(this.rows)
  }

  /** The text in the place of the Run button in a build with no Claude panel, or null. */
  get runNote(): string | null {
    const capabilities = this.host.host?.capabilities()
    return capabilities && !capabilities.claude
      ? `Run Coder insights in ${capabilities.whereItWorks}`
      : null
  }

  /** Why the screen shows no group, or null. */
  get message(): string | null {
    if (this.rows.length > 0) return null
    const links = this.stackList.repoLinks.get(this.args.repo)
    if (links?.state === 'error') return links.message
    if (links?.state === 'none') return `${this.args.repo} has no knowledge base.`
    return `${this.args.repo} has no Coder insights yet.`
  }

  /** Copies the command of the skill, as "Run a round" does (FR-27). */
  run = (): Promise<void> => this.clipboard.copy(runCommand())

  <template>
    <article class='kiln-insights' data-test-kiln-coder-insights>
      <header class='kiln-insights-head'>
        <p class='kiln-stack-overline' data-test-kiln-coder-insights-overline>{{this.overline}}</p>
        <h1 class='kiln-stack-title' data-test-kiln-coder-insights-title>Insights</h1>
      </header>
      {{! The Feature cycles tab comes with its screen (flag tracker.cycles of the Kiln Tracker PRD). }}
      <Tabs @value='coder' @activationMode='manual' @name='insights' as |t|>
        <div
          {{t.list variant='line'}}
          class='kiln-pr-tabs kiln-insights-tabs'
          aria-label='Insights'
        >
          <LinkTo
            @route='insights'
            @models={{this.models}}
            data-test-kiln-insights-tab
            {{t.trigger value='coder'}}
          >Coder insights
            <Badge @variant='secondary' class='kiln-count'>{{this.rows.length}}</Badge></LinkTo>
        </div>
        <t.Content @value='coder' class='kiln-insights-panel'>
          <p class='kiln-insights-intro'>The findings of polish rounds that come back across pull
            requests, and the fixes that stop them. Kiln reads the groups from
            <code>links.json</code>
            on
            <code>main</code>
            and the live state of each insight pull request.</p>

          {{! The board draws plain tiles, as the stack page does: a Joinery Card is too much here. }}
          <ul class='kiln-stack-tiles' aria-label='Coder insights at a glance'>
            {{#each this.tiles as |tile|}}
              <li class='kiln-stack-tile'>
                <span
                  class='kiln-stack-tile-name'
                  data-test-kiln-insights-tile-name
                >{{tile.name}}</span>
                <span
                  class='kiln-stack-tile-value'
                  data-test-kiln-insights-tile-value
                >{{tile.value}}
                  {{#if tile.accent}}<span
                      class='kiln-stack-tile-accent'
                      data-tone={{tile.tone}}
                    >{{tile.accent}}</span>{{/if}}</span>
                <span
                  class='kiln-stack-tile-note'
                  data-test-kiln-insights-tile-note
                >{{tile.note}}</span>
              </li>
            {{/each}}
          </ul>

          <section class='kiln-insights-run' aria-label='Run Coder insights'>
            {{#if this.runNote}}
              <p class='kiln-insights-run-note' data-test-kiln-coder-insights-run-note>
                {{this.runNote}}
              </p>
            {{else}}
              <Button {{on 'click' this.run}} data-test-kiln-insights-run><Icon @icon={{Play}} />Run
                Coder insights</Button>
            {{/if}}
            <ul class='kiln-insights-args' aria-label='The arguments of the run'>
              {{#each RUN_ARGS as |arg|}}
                <li><code
                    class='kiln-insights-arg'
                    data-test-kiln-insights-run-arg
                  >{{arg}}</code></li>
              {{/each}}
            </ul>
            <p class='kiln-muted kiln-insights-run-text'>The run uses a temporary worktree of
              <code>main</code>. It asks no question.</p>
          </section>

          <div class='kiln-insights-body'>
            <section class='kiln-insights-groups' aria-labelledby='kiln-insights-groups-title'>
              <div class='kiln-insights-groups-head'>
                <h2 id='kiln-insights-groups-title' class='kiln-insights-h2'>Findings that come back</h2>
                <span class='kiln-muted'>{{this.rows.length}} groups · open first</span>
              </div>
              {{#if this.message}}
                <p class='kiln-muted' data-test-kiln-coder-insights-message>{{this.message}}</p>
              {{else}}
                <ul class='kiln-insights-rows'>
                  {{#each this.rows key='id' as |row index|}}
                    <li>
                      <GroupCard
                        @row={{row}}
                        @rows={{this.rows}}
                        @open={{isFirst index}}
                        @repo={{@repo}}
                      />
                    </li>
                  {{/each}}
                </ul>
              {{/if}}
            </section>

            <Card class='kiln-card kiln-insights-how' as |c|>
              <c.Header>
                <c.Title><h2 class='kiln-insights-h2'>How a group becomes a fix</h2></c.Title>
              </c.Header>
              <c.Content>
                <ol class='kiln-insights-kinds' aria-label='The kinds of fix, first that fits'>
                  {{#each KINDS as |kind index|}}
                    <li>
                      {{#unless (isFirst index)}}<Icon @icon={{ArrowRight}} />{{/unless}}
                      <span class='kiln-insights-kind-chip'>{{kind}}</span>
                    </li>
                  {{/each}}
                </ol>
                <ol class='kiln-insights-steps'>
                  {{#each STEPS as |step|}}
                    <li>
                      <strong data-test-kiln-insights-step>{{step.title}}</strong>
                      {{step.text}}
                    </li>
                  {{/each}}
                </ol>
                <p class='kiln-insights-how-foot'>The
                  <code>coder-insights</code>
                  skill writes each group to
                  <code>tree.json</code>. A dismissed group stays dismissed, with its reason.</p>
              </c.Content>
            </Card>
          </div>
        </t.Content>
      </Tabs>
    </article>
  </template>
}
