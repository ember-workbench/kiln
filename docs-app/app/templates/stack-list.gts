import { LinkTo } from '@ember/routing'
import { Badge } from '@ember-joinery/ember'

/** The list of the pull requests that you opened, in groups, with the signals of each one. */
<template>
  <article class='guide-prose'>
    <h1>The stack list</h1>
    <p>
      After you sign in, Kiln shows
      <strong>Stacks</strong>: each open pull request that you created on GitHub. Kiln puts the pull
      requests in groups.
    </p>

    <h2>The groups</h2>
    <ul>
      <li><strong>A GitHub stack</strong>: each pull request is at its position in the stack.</li>
      <li>
        <strong>A chain of branches</strong>: a pull request has its base on the head branch of
        another open pull request.
      </li>
      <li>
        <strong>A tree of branches</strong>: two or more pull requests have their base on the head
        branch of the same pull request.
      </li>
      <li><strong>One pull request</strong>: a pull request with no stack and no chain.</li>
    </ul>

    <h2>The views</h2>
    <p>
      Select a view in
      <strong>View</strong>. Each view shows the same groups.
    </p>
    <ul>
      <li><strong>Tree</strong>: a line for each pull request, under the name of its plan. A rail
        joins the pull requests of a stack, down to its base branch.</li>
      <li><strong>Cards</strong>: one card for each group, with its pull requests top first.</li>
      <li><strong>Graph</strong>: each group as a lane, on the trunk of its base branch.</li>
    </ul>
    <p>
      On a screen less than 600 px wide, the list uses the phone layout. The sidebar is then behind
      <strong>Menu</strong>, at the top of the page.
    </p>

    <h2>The signals</h2>
    <p>
      Each pull request has four signals. Each signal has a word. Grey is the normal state. A colour
      says that someone must act. In the Tree,
      <strong>Draft</strong>
      or
      <strong>Conflicts</strong>
      shows after the title, and
      <strong>Ready</strong>
      does not show.
    </p>
    <dl class='guide-signals'>
      <dt>Review</dt>
      <dd>
        <Badge @variant='secondary'>Approved</Badge>
        <Badge @variant='secondary'>Changes requested</Badge>
        <Badge @variant='secondary'>Review required</Badge>
        <Badge @variant='secondary'>No review rule</Badge>
      </dd>
      <dt>Checks</dt>
      <dd>
        <Badge @variant='secondary'>Checks pass</Badge>
        <Badge @variant='secondary'>Checks fail</Badge>
        <Badge @variant='secondary'>Checks run</Badge>
        <Badge @variant='secondary'>No checks</Badge>
      </dd>
      <dt>Restack</dt>
      <dd>
        <Badge @variant='secondary'>Up to date</Badge>
        <Badge @variant='secondary'>Needs restack</Badge>
        <Badge @variant='secondary'>Restack unknown</Badge>
      </dd>
      <dt>State</dt>
      <dd>
        <Badge @variant='secondary'>Ready</Badge>
        <Badge @variant='secondary'>Draft</Badge>
        <Badge @variant='secondary'>Conflicts</Badge>
      </dd>
    </dl>

    <h2>The rail and the panel</h2>
    <p>
      Read the rail from the bottom up. A filled node is ready to merge. A grey ring waits for a
      review or for checks. A red ring is blocked. A dashed ring needs a restack.
    </p>
    <p>
      Click a pull request or a stack to see its stack in the panel: a box for each pull request,
      the next step, and the plan. When the pull request at the base is ready, the panel has
      <strong>Merge</strong>
      with its number. The button opens the merge box of GitHub.
    </p>

    <h2>The links to the plan</h2>
    <p>
      Kiln finds the issue ID of each pull request, by the rules of Linear: in the branch name, in
      the title, or in the description. Then it reads
      <code>links.json</code>
      of the knowledge base of the repo. A chip shows the issue, the work item of the plan, and each
      ADR. Click a chip to see the links.
    </p>
    <p>A gap mark shows when a pull request has no issue, when the plan has no work item for the
      issue, or when the repo has no knowledge base. Read
      <LinkTo @route='plan-links'>Links to the plan</LinkTo>.</p>

    <h2>Refresh the list</h2>
    <p>
      The foot of the sidebar shows the time of the last update. The account menu shows the GitHub
      points that are left. Click
      <strong>Refresh</strong>
      to read the list again. When the points are low, Kiln shows "GitHub points are low: refresh by
      hand".
    </p>

    <h2>Next</h2>
    <p>Click the title of a pull request to open
      <LinkTo @route='pr-page'>the pull request page</LinkTo>.</p>
  </article>
</template>
