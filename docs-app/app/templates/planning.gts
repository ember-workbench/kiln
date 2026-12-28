import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** Projects, initiatives, cycles, triage, the inbox, subscriptions and links (FR-23). */
<template>
  <article class='guide-prose'>
    <h1>Projects, cycles and triage</h1>
    <GuideStatus @state='In progress'>
      Projects, initiatives, cycles, triage, the inbox, subscriptions and links are built, behind
      the flag tracker.planning. File uploads, comments in the inbox and the export of these records
      are not built.
    </GuideStatus>

    <p>
      Open
      <strong>Issues</strong>
      in the bar, then select
      <strong>Projects and cycles</strong>. The page has four tabs: Projects, Cycles, Triage and
      Inbox. Each record is in the team document on your device, so the page works with no network.
    </p>

    <h2>Projects and initiatives</h2>
    <p>
      A project has a name, a lead, a status, repos, milestones and updates. An issue is in a
      project when its project field has the name of the project. So the name of a project does not
      change after you make it. An initiative groups projects.
    </p>
    <ul>
      <li>Select the name of a project to see its milestones and its updates.</li>
      <li>Tie the project to its repos: type each one as owner/name, or paste its address of GitHub.
        The panel of each issue of the project shows links to them.</li>
      <li>Set the status: Planned, Started, Paused, Completed or Canceled.</li>
      <li>Post an update with a health: On track, At risk or Off track.</li>
      <li>Add a milestone with a target date.</li>
    </ul>

    <h2>Cycles and their capacity</h2>
    <p>
      A cycle has a start, an end and a capacity in days. Kiln adds the likely days of the issues of
      the cycle, and compares the sum with the capacity. A canceled issue does not count. An issue
      with no estimate adds no days. For example, a cycle of 30 days with 34 likely days shows "4
      days over". The issue panel shows the cycle with its likely days, for example "Cycle 4 ·
      likely 18 of 24 days".
    </p>

    <h2>Triage</h2>
    <p>
      The Triage tab lists the issues in the Triage state, the newest first. Open an issue to see
      the panel. The panel has three actions:
    </p>
    <ul>
      <li><strong>Accept</strong>
        moves the issue to Backlog. It needs no estimate.</li>
      <li><strong>Decline</strong> moves the issue to Canceled. It needs no estimate.</li>
      <li><strong>Mark as duplicate</strong>
        adds a duplicate relation to the other issue and moves the issue to Canceled.</li>
    </ul>

    <h2>Subscriptions, links and the inbox</h2>
    <p>
      You follow an issue when you made it, when it is assigned to you, or when you select
      <strong>Subscribe</strong>
      in the panel. The inbox shows the changes of state of the last 14 days on the issues that you
      follow. It does not show your own changes. Select
      <strong>Mark all as read</strong>
      to clear the count on the tab.
    </p>
    <p>
      The panel also attaches links to an issue. Kiln keeps only https links.
    </p>

    <p>
      See also
      <LinkTo @route='issues'>Issues and keys</LinkTo>.
    </p>
  </article>
</template>
