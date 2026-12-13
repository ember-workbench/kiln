import { LinkTo } from '@ember/routing'
import { Button } from '@ember-joinery/ember'
import {
  DEMO,
  DEMO_INSIGHTS,
  DEMO_PLAN,
  DEMO_POLISH,
  DEMO_STACK,
  DEMO_STICK,
  MOCKUPS,
} from 'docs-app/pages'

/** The demo at /kiln/demo/: the app on recorded data, its story stick, and the screens of the tracker plan. */
<template>
  <article class='guide-prose'>
    <h1>Try the demo</h1>
    <p>
      The demo is the Kiln PWA on recorded GitHub data. You need no account, and it does not connect
      to GitHub. Nothing that you do in the demo goes to GitHub.
    </p>
    <div class='guide-actions'>
      <Button @as='a' href={{DEMO}}>Open the demo</Button>
    </div>

    <h2>What the demo shows</h2>
    <p>
      The demo shows
      <a href={{DEMO_STACK}}>Stack #5</a>
      of the repo ember-workbench/harnessed: four pull requests for the plan "Playwright driver".
    </p>
    <ul>
      <li>#141 is ready to merge. Its polish ladder has two rounds.</li>
      <li>#142 needs a new review, and a check fails. It has two commits after its last polish
        round, so its ladder is stale.</li>
      <li>#144 waits for a review. Its ladder has three rounds, and each round has a report.</li>
      <li>#145 is a draft, with no polish round yet.</li>
    </ul>
    <p>
      Each pull request shows its links to the plan: the issues of the team HAR, the work items and
      ADR-0011. Open
      <a href={{DEMO_POLISH}}>the polish ladder of #144</a>
      to see its rounds, their findings and the report of each round.
    </p>
    <p>
      <a href={{DEMO_PLAN}}>The plan Playwright driver</a>
      shows the forecast, the story stick, the work items, the requirements with the health of each
      pull request, and the polish ladders of the plan. The forecast comes from the engine of the
      tracker and the history of the team HAR.
    </p>
    <p>
      <a href={{DEMO_INSIGHTS}}>Coder insights</a>
      shows the findings that come back in the polish rounds of the repo, and the insight pull
      request #147.
    </p>

    <h2>The story stick</h2>
    <p>
      The demo turns on the flag of the story stick. Select
      <strong>Story stick</strong>
      in the bar, then the plan "Playwright driver". It has five work items with three estimates
      each.
    </p>
    <p>
      The estimates of the plan and the history of the team HAR are samples.
    </p>
    <div class='guide-actions'>
      <Button @as='a' @variant='outline' href={{DEMO_STICK}}>Open the story stick</Button>
    </div>

    <h2>What the demo does not do</h2>
    <ul>
      <li>The demo has only the recorded data. A part with no recorded answer shows an error.</li>
      <li>The demo is the PWA, so it has no restack. Restack works in the desktop app.</li>
      <li>The clock of the demo stops at 14:02 UTC on 4 December 2026.</li>
    </ul>
    <p>
      To use Kiln with your own pull requests, read
      <LinkTo @route='sign-in'>Sign in</LinkTo>.
    </p>

    <h2>The screens of the tracker</h2>
    <p>
      The story stick and the forecast are the screens of the tracker in Kiln now. The one-pager of
      the tracker has mock-ups of four screens. They are pictures in HTML, with sample data:
    </p>
    <ul>
      <li><a href='{{MOCKUPS}}issues.html'>The issue list</a>: issues with keys, states and three
        estimates.</li>
      <li><a href='{{MOCKUPS}}story-stick.html'>The story stick</a>: the plan in points, with the
        range of each item.</li>
      <li><a href='{{MOCKUPS}}cycles.html'>Feature cycles</a>: the stages of each feature, its flag
        source, and the prediction.</li>
      <li><a href='{{MOCKUPS}}operate.html'>Operate</a>: the Benchdog flags and their rollouts, a
        Waffle flag read only, and the flag sources.</li>
    </ul>
    <p>
      The flag sources are in
      <LinkTo @route='flag-sources'>Flag sources</LinkTo>.
    </p>
  </article>
</template>
