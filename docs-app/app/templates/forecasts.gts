import GuideStatus from 'docs-app/components/guide-status'

/** The delivery forecast and the check of the ranges (FR-24, FR-25). */
<template>
  <article class='guide-prose'>
    <h1>Forecasts and the range check</h1>
    <GuideStatus @state='In progress'>
      The forecast panel, the Plan card, the hints and the insights of the estimates are built,
      behind the flag tracker.forecast. The forecast route of the server is not built.
    </GuideStatus>

    <h2>The forecast</h2>
    <p>
      The forecast turns what is left of a plan, a project or a cycle into a length of time. Each
      run of the engine draws:
    </p>
    <ul>
      <li>the days of each item, from its three estimates;</li>
      <li>the bias of the team: how many times its likely time the team really takes to Live, from
        its Live issues;</li>
      <li>the review time, for an item in review.</li>
    </ul>
    <p>
      The forecast says days or weeks, and no date. For example: "lands in 1.5 to 4.5 weeks, most
      likely 2.5". A team needs 20 Live issues before Kiln gives a forecast.
    </p>

    <h2>The forecast panel</h2>
    <p>
      The stick of a project or a cycle has the Forecast panel of the Plan board. It shows:
    </p>
    <ul>
      <li>when what is left lands, for example "What is left lands in 1 to 2.5 weeks, most likely
        1.5";</li>
      <li>the bias of your team, from its Live issues;</li>
      <li>where the plan ends in the 2,000 runs, as bars from the 1st to the 99th percentile;</li>
      <li>the chance to land in 1 week, 2 weeks, and so on;</li>
      <li>the item that sets the span most often.</li>
    </ul>

    <h2>The range check</h2>
    <p>
      The range of an issue is right when its real days to Live are from its optimistic time to its
      pessimistic time. For each team and likely time, Kiln shows how often an issue landed inside
      its range, and how wide the ranges are. The target is 80%.
    </p>
    <p>
      For example: 37 of 50 Live issues of the team KLN landed inside their range. Kiln shows 74%,
      and the target of 80%. The ranges of the team are too narrow.
    </p>
    <p>
      Next to a new estimate, Kiln shows the real days to Live of past issues with the same likely
      time, and how many went over their pessimistic time. That helps you choose the range.
    </p>

    <h2>The Plan card</h2>
    <p>
      The issues page has a Plan card next to the Ranges card. It shows the forecast of the first
      started project with days left. For example: "Playwright driver: 15 of 18 days are left, most
      likely 1.5 weeks."
    </p>

    <h2>The insights of the estimates</h2>
    <p>
      Select
      <strong>Insights</strong>
      on the issues page. To see one project, select
      <strong>Insights of</strong>
      the project on the Projects tab, or choose it in
      <strong>Scope</strong>. The page shows:
    </p>
    <ul>
      <li>the check of the ranges, its target of 80%, the width of the ranges, and the bias of the
        team;</li>
      <li>for each likely time: the Live issues, how many landed inside their range, how many went
        over their pessimistic time, and the days to Live;</li>
      <li>the days done and left of each project and each cycle;</li>
      <li>the flow of the states: the issues in each state now.</li>
    </ul>
    <p>
      The bias comes from the whole team, so a project gets the same bias as its team. All times are
      calendar days. With the flag off, the stick shows the plan end in estimated days only, with no
      bias.
    </p>
  </article>
</template>
