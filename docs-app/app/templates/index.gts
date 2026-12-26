import { LinkTo } from '@ember/routing'
import { Button, Card } from '@ember-joinery/ember'
import { APP, DEMO, DOCS, REPO } from 'docs-app/pages'

/** The overview: what Kiln does now, what the tracker adds, and how Kiln links to Lumberyard. */
<template>
  <article class='guide-prose'>
    <p class='guide-eyebrow'>Kiln</p>
    <h1>The Kiln guide</h1>
    <p class='guide-lead'>
      Kiln shows your open pull requests on GitHub as stacks. Each pull request shows its review,
      its checks, its restack need and its state. Each pull request also links to its issue and to
      its plan. The tracker is the next part of Kiln: issues, estimates and forecasts for that plan.
    </p>
    <div class='guide-actions'>
      <Button @as='a' href={{APP}}>Open Kiln</Button>
      <Button @as='a' @variant='outline' href={{DEMO}}>Try the demo</Button>
      <Button @as='a' @variant='outline' href={{REPO}}>GitHub</Button>
      <Button @as='a' @variant='outline' href={{DOCS}}>Knowledge base</Button>
    </div>

    <h2>Review stacks of pull requests</h2>
    <p>You can use these parts of Kiln now:</p>
    <ul>
      <li>
        <LinkTo @route='stack-list'>The stack list</LinkTo>: your open pull requests in groups, in
        three views. Each pull request has four signals.
      </li>
      <li>
        <LinkTo @route='pr-page'>The pull request page</LinkTo>: the conversation, the commits, the
        checks and the changed files, with the other pull requests of the stack.
      </li>
      <li>
        <LinkTo @route='plan-links'>Links to the plan</LinkTo>: the issue, the work item and the
        ADRs of each pull request, from the knowledge base of the repo.
      </li>
    </ul>

    <h2>Plan the work: the tracker</h2>
    <p>
      The tracker is planned. Its engine is built and tested, but it has no screens yet. Each page
      of the group Plan starts with what is built now.
    </p>
    <ul>
      <li><LinkTo @route='tracker'>The tracker</LinkTo>: the plan, and its ten release steps.</li>
      <li>
        <LinkTo @route='issues'>Issues and keys</LinkTo>: issues that work with no network, with
        keys such as KLN-23.
      </li>
      <li>
        <LinkTo @route='story-stick'>Estimates and the story stick</LinkTo>: three estimates in days
        for each item, and the plan in estimated days.
      </li>
      <li>
        <LinkTo @route='forecasts'>Forecasts and the range check</LinkTo>: the plan in weeks, from
        the history of the team.
      </li>
      <li>
        <LinkTo @route='rollouts'>Rollouts and the Live state</LinkTo>: Benchdog flags move the
        issues to In release and to Live.
      </li>
      <li>
        <LinkTo @route='feature-cycles'>Feature cycles and predictions</LinkTo>: the build, wait,
        rollout and bake of each feature, and a prediction from similar features.
      </li>
      <li>
        <LinkTo @route='database'>The database</LinkTo>: Neon, Supabase or a Postgres server of your
        own.
      </li>
    </ul>

    <h2>Kiln and Lumberyard</h2>
    <p>
      Lumberyard is the knowledge base app of Ember Workbench. The plans of a team are in it, with
      their comments. Kiln links each pull request to its plan. With the Lumberyard plan, that link
      opens the section of the plan in Lumberyard, with its comments. Lumberyard links back to the
      pull requests that change each page. Read
      <LinkTo @route='lumberyard'>Kiln and Lumberyard</LinkTo>.
    </p>

    <h2>The desktop app and the PWA</h2>
    <div class='guide-cards'>
      <Card as |c|>
        <c.Header>
          <c.Title><h3>Desktop</h3></c.Title>
          <c.Description>An Electron app.</c.Description>
        </c.Header>
        <c.Content>
          <p>It uses the accounts of the GitHub CLI (<code>gh</code>), or the Kiln GitHub App.</p>
          <p><LinkTo @route='install'>Install the desktop app</LinkTo></p>
        </c.Content>
      </Card>
      <Card as |c|>
        <c.Header>
          <c.Title><h3>Web and phone</h3></c.Title>
          <c.Description>A PWA at ember-workbench.dev/kiln/app/.</c.Description>
        </c.Header>
        <c.Content>
          <p>It signs in with the Kiln GitHub App. Install it on the home screen of your phone.</p>
          <p><LinkTo @route='pwa'>Use the PWA</LinkTo></p>
        </c.Content>
      </Card>
    </div>

    <h2>Where to start</h2>
    <ol>
      <li><LinkTo @route='demo'>Try the demo</LinkTo>: Kiln on recorded data, with no account.</li>
      <li>
        <LinkTo @route='install'>Install the desktop app</LinkTo>, or
        <LinkTo @route='pwa'>use the PWA</LinkTo>.
      </li>
      <li><LinkTo @route='sign-in'>Sign in</LinkTo> with GitHub.</li>
    </ol>
    <p>
      The plan and each decision are in the
      <a href={{DOCS}}>knowledge base</a>. Kiln is part of
      <a href='https://ember-workbench.dev/'>Ember Workbench</a>. It uses Joinery, Lattice,
      Switchyard and Harnessed. MIT licence.
    </p>
  </article>
</template>
