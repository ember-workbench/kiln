/** The part of the issues page about the issue panel (FR-9). */
<template>
  <h2>The issue panel</h2>
  <p>
    Click a value to edit it: the title, the state, the priority, the estimate, the assignee, the
    project, the flag, the cycle or a custom field. The check mark or Enter saves the value. The
    cross or Escape keeps the old one. When Kiln refuses a value, the field stays open and says why.
  </p>
  <ul>
    <li>
      <strong>Project</strong>: choose an open project of the team. The panel shows the repos of the
      project, with links to GitHub. You can also choose the project in
      <strong>New issue</strong>.
    </li>
    <li>
      <strong>Estimate</strong>: this value is optional. Type the optimistic, the likely and the
      pessimistic time, from the start of the work to Live. Type days (2 or 1.5), or 6h, 2d or 1w.
      Kiln keeps days. Kiln refuses an optimistic time over the likely time, or a likely time over
      the pessimistic time.
    </li>
    <li>
      The hint under the estimate comes from the Live issues of the team with the same likely time:
      how many days they took to Live, and how many landed inside their range.
    </li>
    <li>
      <strong>Stages</strong>
      shows the days in each stage, up to Live, from the history of the issue.
    </li>
    <li>
      <strong>Effect on the plan</strong>
      shows how many days the range can add to the end of the project of the issue, after its slack.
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
</template>
