import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import { MOCKUPS } from 'docs-app/pages'
import { LatticeGrid } from '@ember-lattice/ember'

const STAGES = [
  { stage: 'Build', from: 'The first start of an issue', to: 'The last merge' },
  { stage: 'Wait', from: 'The last merge', to: 'The first rollout step in production' },
  { stage: 'Rollout', from: 'The first step', to: 'The last time the flag reached 100%' },
  { stage: 'Bake', from: '100%', to: 'Live: 24 hours or more' },
  { stage: 'Cleanup', from: 'Live', to: 'The flag is deleted' },
]

/** The flag sources, in the order that Kiln reads them. `event` is the audit event of Live. */
const SOURCES = [
  {
    source: 'Benchdog',
    steps: 'From the audit log',
    halts: 'Yes',
    live: '',
    event: 'rollout.completed',
  },
  {
    source: 'Waffle and the other read-only sources',
    steps: 'From the poll, every 5 minutes',
    halts: 'No',
    live: '24 hours at 100%',
    event: '',
  },
  {
    source: 'GitHub deployments (no flag)',
    steps: 'None',
    halts: 'No',
    live: 'The first good production deployment after the last merge',
    event: '',
  },
]

const liveText = (row: (typeof SOURCES)[number]) =>
  row.event ? `The ${row.event} event` : row.live

/** The cycle of a feature and its prediction (FR-32 to FR-36). */
<template>
  <article class='guide-prose'>
    <h1>Feature cycles and predictions</h1>
    <GuideStatus @state='In progress'>
      Insights shows the feature cycles, behind the flag tracker.cycles. The server is not deployed,
      and the issue panel does not show the cycle yet.
    </GuideStatus>
    <p>
      A feature is one flag key, and the issues that have it. Kiln makes the cycle of the feature
      from the changes of state of its issues and the events of its flag source.
    </p>
    <p>
      A feature can also use a flag of Waffle or another provider, or no flag. Then the flag events
      come from that source, or from the GitHub deployments. Read
      <LinkTo @route='flag-sources'>Flag sources</LinkTo>.
    </p>

    <h2>The flag sources</h2>
    <p>
      The Kiln server reads each flag source that you configure. When two sources have the same key,
      Kiln uses the first: Benchdog, then the read-only sources.
    </p>
    <div class='guide-grid'>
      <LatticeGrid
        @data={{SOURCES}}
        @label='The flag sources of a feature cycle'
        @rowHeight='auto'
        as |g|
      >
        <g.Column @id='source' @label='Source' @size={{200}} @flex={{1}} />
        <g.Column @id='steps' @label='Steps' @size={{180}} @flex={{1}} />
        <g.Column @id='halts' @label='Halts' @size={{70}} />
        <g.Column @id='live' @label='Live' @size={{220}} @flex={{1}} @value={{liveText}}>
          <:cell as |c|><span>{{#if c.data.event}}The
                <code>{{c.data.event}}</code>
                event{{else}}{{c.data.live}}{{/if}}</span></:cell>
        </g.Column>
      </LatticeGrid>
    </div>
    <p>
      A source that reports no halts makes the halt rate too low. So Insights says how many Live
      features have a source that reports halts, for example "Halts from 26 of 31 Live features".
      The tables show n/a for the halts of such a feature.
    </p>

    <h2>The stages</h2>
    <div class='guide-grid'>
      <LatticeGrid @data={{STAGES}} @label='The stages of a feature cycle' @rowHeight='auto' as |g|>
        <g.Column @id='stage' @label='Stage' @size={{110}} />
        <g.Column @id='from' @label='From' @size={{200}} @flex={{1}} />
        <g.Column @id='to' @label='To' @size={{200}} @flex={{1}} />
      </LatticeGrid>
    </div>
    <p>
      Each stage is in calendar days. A halt sends the feature back to the rollout, so the bake
      counts from the last time the flag reached 100%.
    </p>

    <h2>Rollout signals</h2>
    <p>
      Kiln reads the exposure of the flag from each audit entry in production. Each rise is a step.
      Kiln counts the halts, the kills, the fixes that merge after the first step, and the time from
      a halt to the next step. A change in staging does not change the cycle.
    </p>
    <p>
      Only Benchdog reports halts. When some features use another source, the halt rate counts only
      the features on Benchdog, and Kiln shows how many they are.
    </p>

    <h2>The prediction</h2>
    <p>
      Kiln finds the 10 Live features of the team with the signals most like the new feature: its
      likely days, the spread of its estimates, its issues, its teams, its guards, its approval and
      its halts. Each of 2,000 runs takes one of the 10 features, and draws each stage from it. For
      example: "Live in 1.5 to 3 weeks, most likely 2". A team needs 10 Live features. With fewer,
      Kiln shows the forecast.
    </p>
    <p>
      Each new event changes the prediction. A stage in progress draws only from the features that
      took longer than the time so far. When a guard halts a rollout, the prediction moves out.
    </p>

    <h2>Insights</h2>
    <p>
      Open
      <strong>Cycles</strong>
      in the bar. The page shows the cycles of the first team of your GitHub login:
    </p>
    <ul>
      <li>The Live features each week, the days from the merge to Live, the share of the rollouts
        with a halt or a kill, and the time to restore.</li>
      <li>The feature now: the feature that is furthest in its cycle, with its stages, its signals
        and its prediction. A chart shows the days to Live of the 2,000 runs.</li>
      <li>The 10 Live features most like the feature now.</li>
      <li>The cycles of the last 12 Live features, with the steps and the halts of each rollout.</li>
    </ul>

    <h2>Kiln checks its predictions</h2>
    <p>
      Kiln predicts each past feature at its start, from the features before it. It shows the share
      of the features that landed inside their predicted range.
    </p>
    <p>See the <a href='{{MOCKUPS}}cycles.html'>mock-up of the feature cycles</a>.</p>
  </article>
</template>
