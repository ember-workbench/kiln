import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import { DOCS } from 'docs-app/pages'
import { LatticeGrid } from '@ember-lattice/ember'

const STICK = 'Estimates and the story stick'
const CYCLES = 'Feature cycles and predictions'

const PARTS = [
  {
    part: 'The schedule: bars by blockers and by lanes',
    item: 'WI-1',
    route: 'story-stick',
    page: STICK,
  },
  {
    part: 'Three estimates, and the range of a plan',
    item: 'WI-2',
    route: 'story-stick',
    page: STICK,
  },
  {
    part: 'The forecast, and the range check',
    item: 'WI-3',
    route: 'forecasts',
    page: 'Forecasts and the range check',
  },
  { part: 'The cycle of a feature', item: 'WI-30', route: 'feature-cycles', page: CYCLES },
  { part: 'The prediction of a feature', item: 'WI-31', route: 'feature-cycles', page: CYCLES },
  {
    part: 'Issue keys, and the key ledger',
    item: 'WI-33',
    route: 'issues',
    page: 'Issues and keys',
  },
  {
    part: 'The database, and the key ledger on Postgres',
    item: 'WI-34',
    route: 'database',
    page: 'The database',
  },
]

/** The tracker of Kiln: what it is, what is built, and the release steps of its plan. */
<template>
  <article class='guide-prose'>
    <h1>The tracker</h1>
    <GuideStatus @state='Planned'>
      The engine is built and tested in @kiln/tracker. The screens and the server are not built.
    </GuideStatus>
    <p>
      The plans of the Workbench end with work items, but no tracker holds them. The tracker of Kiln
      will hold them as issues. It will also show how big the work is, and when it will land.
    </p>

    <h2>What the tracker will do</h2>
    <ul>
      <li>
        Import the work items of a PRD as issues, with their estimates, their team and their
        blockers.
      </li>
      <li>
        Keep each team in a local document. You can make and edit issues with no network. Two
        persons and an agent can edit one issue at the same time, with no conflict.
      </li>
      <li>Move an issue to In review when its pull request opens, and to Done at the merge.</li>
      <li>
        Move an issue to In release and to Live from the rollout of its Benchdog flag.
      </li>
      <li>Show the plan on the story stick, in estimated days, with a range for each item.</li>
      <li>Give a forecast in days or weeks from the history of the team, and no date.</li>
      <li>Predict each feature from the 10 most similar features of the team.</li>
    </ul>

    <h2>What is built</h2>
    <p>
      The engine of the tracker is in the package @kiln/tracker. Each part is a pure function with a
      seed, so Kiln, the server and skillsaw give the same numbers for the same plan. Each part has
      unit tests.
    </p>
    <div class='guide-grid'>
      <LatticeGrid @data={{PARTS}} @label='The parts of the engine' @rowHeight='auto' as |g|>
        <g.Column @id='part' @label='Part' @size={{240}} @flex={{1}} />
        <g.Column @id='item' @label='Work item' @size={{100}} />
        <g.Column @id='page' @label='Page' @size={{220}} @flex={{1}}>
          <:cell as |c|><LinkTo @route={{c.data.route}}>{{c.text}}</LinkTo></:cell>
        </g.Column>
      </LatticeGrid>
    </div>

    <h2>The release steps</h2>
    <p>The plan has ten release steps. Each step goes out behind a Benchdog flag.</p>
    <ol>
      <li>The Kiln server, Benchdog flags in Kiln, and the Operate area.</li>
      <li>The schedule, three estimates, the range of a plan, and the story stick of a plan.</li>
      <li>Teams, issues, keys, relations, co-edit with no network, and export.</li>
      <li>
        The import of a PRD, pull requests that move issues, and edits on the story stick.
      </li>
      <li>Guarded rollouts, the Live state, and the cycle of each feature.</li>
      <li>The board, the table, the sheet, views, the palette and search.</li>
      <li>Projects, cycles, triage, forecasts, insights and predictions.</li>
      <li>Teams that Linear keeps, and imports from Linear.</li>
      <li>Agents that take ready work.</li>
      <li>The other rows of the parity table, and a Kiln server of your own.</li>
    </ol>

    <h2>The plan</h2>
    <p>
      The one-pager and the PRD "Kiln Tracker" are in the
      <a href={{DOCS}}>knowledge base</a>. The PRD has 37 functional requirements and 34 work items.
    </p>
  </article>
</template>
