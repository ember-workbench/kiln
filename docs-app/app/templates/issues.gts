import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import IssuePanelGuide from 'docs-app/components/issue-panel-guide'
import IssueViewsGuide from 'docs-app/components/issue-views-guide'

/** Issues and their keys (FR-9, FR-12, FR-37). */
<template>
  <article class='guide-prose'>
    <h1>Issues and keys</h1>
    <GuideStatus @state='In progress'>
      The issue list, the board and the issue panel are built, behind the flag tracker.issues. The
      swimlanes, the table, the sheet and the saved views are built, behind the flag tracker.views.
      The palette and search are built, behind the flag tracker.palette. The co-edit of the issue
      text and its named versions are not built.
    </GuideStatus>

    <h2>An issue</h2>
    <p>
      An issue has a key, a title, a description, a state, a priority and three estimates. It also
      has an assignee, labels, a parent, a project, a cycle, a due date and the key of a Benchdog
      flag. Each team has its own workflow. Each state of a workflow has a category: triage,
      backlog, todo, started, review, done, in release, live or canceled.
    </p>

    <h2>Issues with no network</h2>
    <p>
      Each team is a document on your device, and Dovetail syncs it. You can make and edit issues
      with no network. When two persons edit one issue at the same time, each field merges on its
      own, and no conflict dialog shows. Each change of state is a new record, with its time and its
      actor: a person, an agent, GitHub or Benchdog.
    </p>

    <h2>The issue list and the board</h2>
    <p>
      Open
      <strong>Issues</strong>
      in the bar. Kiln shows the issues of your team from the copy on your device. The list groups
      the issues by state. Each row shows the priority, the key, the title, the likely time in days
      with its range, and the assignee. An estimate is optional. A Live issue stays in the list for
      14 days.
    </p>
    <ul>
      <li>Select <strong>Board</strong> to see the work after triage, from Backlog to Live.</li>
      <li>
        An issue in triage is not on the board. Open it and select
        <strong>Accept</strong>. It goes to Backlog. The line over the board counts these issues and
        opens the first one.
      </li>
      <li>Drag a card to another lane to change its state. You can also press Space on a card.</li>
      <li>
        In release and Live come from GitHub and Benchdog. Kiln refuses a move there, and the card
        goes back.
      </li>
      <li>Click a row or a card, or press Enter on a card, to open the issue panel.</li>
    </ul>

    <IssueViewsGuide />

    <h2>The palette and search</h2>
    <p>
      Press
      <kbd>⌘K</kbd>
      (<kbd>Ctrl+K</kbd>
      on Windows and Linux), or click
      <strong>Search or run a command</strong>
      at the top of the issues. Type a few letters of a command or of an issue.
    </p>
    <p>When an issue is open in the panel, the palette has these commands for it:</p>
    <ul>
      <li><strong>Set the estimates of HAR-62</strong>: type three times in days, for example
        <code>3 5 8</code>.</li>
      <li><strong>Set the state of HAR-62</strong>: choose a state. In release and Live are not in
        the list, because GitHub and Benchdog set them.</li>
      <li><strong>Set the priority of HAR-62</strong>: choose a priority.</li>
      <li><strong>Assign HAR-62</strong>: choose a person of the team, or No assignee.</li>
      <li><strong>Set the project of HAR-62</strong>: choose an open project, or No project.</li>
    </ul>
    <p>
      Each command is a change of the team document, as an edit in the panel is. Press
      <kbd>⌘Z</kbd>
      to undo it. With no network, the change waits in the local copy.
    </p>
    <p>
      Search finds the issues of your team by key, by old key and by title. It reads the local copy,
      so it works with no network. With the network, it also finds the issues of your other teams on
      the server. Choose an issue of your team to open it in the panel. An issue of another team
      only shows in the list: Kiln opens one team now.
    </p>

    <IssuePanelGuide />

    <h2>Keys</h2>
    <p>
      Each issue has a permanent ID from the moment you make it. The key, for example KLN-23, is the
      name that people use. Only the Kiln server gives keys:
    </p>
    <ol>
      <li>You make an issue with no network. It shows <strong>KLN-new</strong>.</li>
      <li>At the first sync, the ledger of the team gives the next number, for example KLN-23.</li>
      <li>When two persons make issues at the same time, each issue gets its own number.</li>
    </ol>
    <p>The ledger has these rules:</p>
    <ul>
      <li>
        A number is never used again. When an issue moves to another team, its number stays with it.
        When the issue moves back, it gets its old key again.
      </li>
      <li>
        A key prefix starts with a capital letter, then has capital letters, digits or underscores,
        for example KLN or OPS_2.
      </li>
      <li>
        An old key stays an alias. After a move to another team, a change of the team key, or an
        import, the old key still finds the issue.
      </li>
    </ul>

    <h2>What the server refuses</h2>
    <p>
      The Kiln server applies each change to its own copy of the team document first. It refuses the
      change, and sends it to no other person, when the change:
    </p>
    <ul>
      <li>sets or changes a key or an alias,</li>
      <li>changes or deletes a change of state in the history,</li>
      <li>moves an issue to In release or Live, as a person or an agent,</li>
      <li>names another person as its author.</li>
    </ul>

    <h2>The export</h2>
    <p>
      An owner of the server can get all the data of the workspace as JSON from
      <code>GET /api/export</code>. Send the session of the owner in the
      <code>Authorization</code>
      header. The answer has each team, issue, relation and change of state. It also has the
      snapshot of each document, with the comment threads of each issue text.
    </p>

    <h2>Keys in branch names</h2>
    <p>
      Kiln gives each issue a branch name from its key and its title, for example
      <code>kln-14-story-stick-edits</code>. A pull request on that branch links to the issue, as
      the
      <LinkTo @route='plan-links'>links to the plan</LinkTo>
      do now. An issue with no key gets no branch name: it must sync first.
    </p>

    <h2>What is built</h2>
    <p>
      The rules are in
      <code>keys.ts</code>
      of @kiln/tracker. The ledger has two stores with the same tests: one in memory, and one on
      Postgres in @kiln/db. The Kiln server uses the Postgres ledger in the rooms of the teams. Read
      <LinkTo @route='database'>The database</LinkTo>.
    </p>
    <p>
      The screens read the team document of @kiln/tracker-docs. The PWA syncs it with Dovetail in
      the room of your team. The desktop app does not open the team rooms yet.
    </p>
  </article>
</template>
