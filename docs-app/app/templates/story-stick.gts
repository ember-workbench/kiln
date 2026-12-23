import GuideStatus from 'docs-app/components/guide-status'
import { DEMO_STICK, MOCKUPS } from 'docs-app/pages'

/** Three estimates, the range of a plan, and the story stick (FR-4 to FR-7, FR-16). */
<template>
  <article class='guide-prose'>
    <h1>Estimates and the story stick</h1>
    <GuideStatus @state='In progress'>
      The story stick of a plan and the stick over the issues of a project or a cycle are built,
      behind flags. The stick of a view, the drag to a lane and the arrow of a blocker are not
      built.
    </GuideStatus>
    <p>
      The story stick shows the plan in estimated days, with no dates. The forecast then corrects
      the days with the real history of the team.
    </p>

    <h2>Three estimates</h2>
    <p>
      Each item has three times in calendar days, from the start of the work to Live: optimistic,
      likely and pessimistic. The optimistic time is the 10th percentile, and the pessimistic time
      is the 90th percentile. For example: 3, 5 and 13 days. Kiln has no points and no scale.
    </p>

    <h2>The schedule</h2>
    <p>
      The engine places one bar for each item. A bar starts at the end of its last blocker. In the
      lane mode, a lane does one bar at a time. Each bar has its start, its lane, its slack and the
      reason for its start.
    </p>

    <h2>The range of a plan</h2>
    <p>
      The engine runs the plan 2,000 times. Each run draws a time for each item from its three
      estimates. The seed is fixed, so the same plan always gives the same numbers. The result is
      the 10th, the 50th and the 90th percentile of the span of the plan. For each item, it also
      gives the share of the runs in which the item sets the span.
    </p>

    <h2>The story stick</h2>
    <p>
      The stick draws each item as a bar with the length of its likely time. A line under the bar
      goes from the optimistic time to the pessimistic time. Kiln reads the plan from
      <code>links.json</code>
      version 3 of the knowledge base of each repo in your stacks. Version 3 gives the three
      estimates in days, the team and the state of each item. Kiln reads version 2 with no
      estimates, because its estimates are points.
    </p>
    <ol>
      <li>Select <strong>Story stick</strong> in the bar of Kiln.</li>
      <li>Select a plan. Kiln draws one row for each item, in groups by team.</li>
      <li>Select
        <strong>One bar at a time in each lane</strong>
        to give the main team 1 to 3 lanes.</li>
      <li>Select <strong>What is left</strong> to remove the done items.</li>
      <li>Select a bar. The panel gives its estimates, why it starts there, and how often it sets
        the span.</li>
    </ol>
    <p>
      The band at the end of the stick goes from the 10th to the 90th percentile of the span. An
      item with no estimate uses the default of its team, with a dashed bar. A loop of blockers
      places no bar of the loop, and Kiln names the loop.
    </p>
    <p>
      The flag
      <code>tracker.story-stick</code>
      turns the stick on. Kiln has no flags server yet, so only
      <a href='{{DEMO_STICK}}'>the demo</a>
      turns it on.
    </p>
    <h2>The stick over issues</h2>
    <p>
      The stick of a project or a cycle draws the issues of your team. Each assignee is a lane. The
      Forecast panel above the stick says when what is left lands. It is in lengths of time, not
      dates.
    </p>
    <ol>
      <li>Open an issue in <strong>Issues</strong>.</li>
      <li>Select the plan of the issue, for example
        <strong>Playwright driver</strong>. Kiln opens the stick of that project.</li>
      <li>Drag the end of a bar to change the likely time. Or select the bar, then press Shift and
        the Right or the Left arrow key to add or remove a half day.</li>
      <li>Select a bar. In the panel, set the
        <strong>Likely</strong>
        time (for example 2, 6h, 2d or 1w), move the issue to another
        <strong>Lane</strong>, or
        <strong>Add a blocker</strong>.</li>
      <li>Press Mod+Z to undo your last edit. The undo does not change the edits of other people.</li>
    </ol>
    <p>
      A dragged likely time snaps to the nearest half day. When the likely time goes above the
      pessimistic time, the pessimistic time moves to it. The panel offers only blockers that make
      no loop.
    </p>
    <p>
      The address of the stick of a project is
      <code>#/issues/stick?project=&lt;project&gt;</code>. For a cycle, use
      <code>?cycle=&lt;cycle&gt;</code>. The flags
      <code>tracker.issues</code>
      and
      <code>tracker.issue-stick</code>
      turn it on.
    </p>
    <p>
      Kiln does not have the stick of a view yet. You cannot drag a bar to another lane or draw an
      arrow for a blocker yet: use the panel.
    </p>
    <p>See the <a href='{{MOCKUPS}}story-stick.html'>mock-up of the story stick</a>.</p>
  </article>
</template>
