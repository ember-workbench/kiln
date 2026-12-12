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
      A Gantt chart turns points into days. The story stick does not: it shows the plan in points,
      by difficulty. The time comes later, from the forecast.
    </p>

    <h2>Three estimates</h2>
    <p>
      Each item has a minimum, a median and a maximum difficulty, on the scale of its team. The
      default scale is 1, 2, 3, 5, 8, 13 and 21. The minimum is the 10th percentile, and the maximum
      is the 90th percentile. For example: 3, 5 and 13 points.
    </p>

    <h2>The schedule</h2>
    <p>
      The engine places one bar for each item. A bar starts at the end of its last blocker. In the
      lane mode, a lane does one bar at a time. Each bar has its start, its lane, its slack and the
      reason for its start.
    </p>

    <h2>The range of a plan</h2>
    <p>
      The engine runs the plan 2,000 times. Each run draws a difficulty for each item from its three
      estimates. The seed is fixed, so the same plan always gives the same numbers. The result is
      the 10th, the 50th and the 90th percentile of the span of the plan. For each item, it also
      gives the share of the runs in which the item sets the span.
    </p>

    <h2>The story stick</h2>
    <p>
      The stick draws each item as a bar with the length of its median. A line under the bar goes
      from the minimum to the maximum. Kiln reads the plan from
      <code>links.json</code>
      version 2 of the knowledge base of each repo in your stacks. Version 2 adds the three
      estimates, the team and the state of each item.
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
      <li>Drag the end of a bar to change the median. Or select the bar, then press Shift and the
        Right or the Left arrow key.</li>
      <li>Select a bar. In the panel, set the
        <strong>Median</strong>, move the issue to another
        <strong>Lane</strong>, or
        <strong>Add a blocker</strong>.</li>
      <li>Press Mod+Z to undo your last edit. The undo does not change the edits of other people.</li>
    </ol>
    <p>
      A new median snaps to the scale of the team. When the median goes above the maximum, the
      maximum moves to the median. The panel offers only blockers that make no loop.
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
