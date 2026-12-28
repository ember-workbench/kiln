import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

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

    <h2>Views, the table and the sheet</h2>
    <p>
      With the flag tracker.views, the View switch also has
      <strong>Table</strong>
      and
      <strong>Sheet</strong>, and a row of view tools shows over the issues.
    </p>
    <ul>
      <li>
        Use the filters to keep only the issues of one assignee, one priority, one project or one
        cycle.
      </li>
      <li>In the list, use <strong>Group by</strong> to group the issues by another field.</li>
      <li>
        On the board, use
        <strong>Swimlanes</strong>
        to show one row for each assignee, priority, project or cycle. Press Space on a card, then
        move it to another row with the arrow keys, to set that field too. With the swimlanes by
        project, each open project has a row, so you can drag the first issue into a new project.
      </li>
      <li>
        The table shows each sub-issue as a row under its parent. Use the column buttons to show or
        hide a column.
      </li>
      <li>
        In the sheet, select rows with the check boxes. Then use
        <strong>Set the state</strong>,
        <strong>Set the priority</strong>,
        <strong>Set the assignee</strong>
        or
        <strong>Set the project</strong>
        to change all of them. Kiln tells you which issues it changed and why it refused the others.
      </li>
      <li>
        Select
        <strong>Save view</strong>, type a name, pick
        <strong>Only me</strong>
        or
        <strong>The team</strong>, and select
        <strong>Save</strong>. A view keeps the surface, the filters, the groups, the swimlanes and
        the columns. Open it again from
        <strong>Saved view</strong>.
      </li>
      <li>
        A view of the team is for each member. Only you can change or delete your own view. The team
        document on the device of each member holds each view, so a member can read your views in
        the data, and an owner sees them in an export.
      </li>
    </ul>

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

    <h2>The issue panel</h2>
    <p>
      Click a value to edit it: the title, the state, the priority, the estimate, the assignee, the
      project, the flag, the cycle or a custom field. The check mark or Enter saves the value. The
      cross or Escape keeps the old one. When Kiln refuses a value, the field stays open and says
      why.
    </p>
    <ul>
      <li>
        <strong>Project</strong>: choose an open project of the team. The panel shows the repos of
        the project, with links to GitHub. You can also choose the project in
        <strong>New issue</strong>.
      </li>
      <li>
        <strong>Estimate</strong>: this value is optional. Type the optimistic, the likely and the
        pessimistic time, from the start of the work to Live. Type days (2 or 1.5), or 6h, 2d or 1w.
        Kiln keeps days. Kiln refuses an optimistic time over the likely time, or a likely time over
        the pessimistic time.
      </li>
      <li>
        The hint under the estimate comes from the Live issues of the team with the same likely
        time: how many days they took to Live, and how many landed inside their range.
      </li>
      <li>
        <strong>Stages</strong>
        shows the days in each stage, up to Live, from the history of the issue.
      </li>
      <li>
        <strong>Effect on the plan</strong>
        shows how many days the range can add to the end of the project of the issue, after its
        slack.
      </li>
      <li><strong>Activity</strong> lists each change of state, with its actor.</li>
      <li>The panel, the row and the card show who else has the issue open now.</li>
      <li>When the Kiln server does not answer, the page says so. Open the page again to try again.</li>
    </ul>
    <p>
      Press Mod+Z to undo your last change, and Mod+Shift+Z to do it again. The undo takes back only
      your own changes, never the changes of another person.
    </p>
    <p>
      With no network, the chip at the top says
      <strong>Offline</strong>
      and counts your edits that wait. The panel of an issue with such an edit says
      <strong>Waits to sync</strong>. Kiln sends the edits when the network comes back.
    </p>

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
