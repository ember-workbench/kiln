import GuideStatus from 'docs-app/components/guide-status'

/** The import of the work items of a plan into the team (FR-14, FR-17). */
<template>
  <article class='guide-prose'>
    <h1>Import a plan</h1>
    <GuideStatus @state='In progress'>
      The import from the story stick is built, behind the flag tracker.import. The issue tools for
      agents are built on the server, and the server is not deployed.
    </GuideStatus>
    <p>
      A plan of skillsaw has work items. The import writes one issue into your team for each work
      item. Then the build of the plan continues in Kiln.
    </p>

    <h2>Import the plan</h2>
    <ol>
      <li>Open the story stick of the plan.</li>
      <li>Select <strong>Import into KLN</strong>. The button names the key of your team.</li>
      <li>Read the report. It counts the new issues, the changed issues and the blockers.</li>
    </ol>
    <p>
      Each issue gets the title and the three estimates of its work item. The title of the plan
      becomes its project, and the team of the work item becomes its label. An issue with a full
      estimate on the scale of the team goes to Backlog. Other issues go to Triage.
    </p>
    <p>
      Each blocker of a work item becomes a
      <code>blocks</code>
      relation. A blocker that is not a work item of the plan stays out, and the report names it.
    </p>

    <h2>Import again</h2>
    <p>
      Import the plan again after a change. Kiln changes the issues that exist and makes no copy.
      The title, the estimate and the blockers between the issues of the plan come from the plan. A
      blocker that you added between two issues of the plan goes away. The state, the place on the
      board and your other changes stay. A work item that is gone from the plan keeps its issue, and
      the report names it.
    </p>
    <p>
      Kiln makes the ID of each issue from the plan and the work item, so an import makes no copy.
      When Kiln is offline, the import button is off. When two people import the same plan offline,
      the server refuses the changes of one of them.
    </p>

    <h2>Delete the import</h2>
    <p>
      Select
      <strong>Delete the import</strong>
      to remove the issues of the plan. An issue that a person or an agent moved stays, because its
      history stays. A deleted issue keeps its key. When you import the plan again, the issue gets
      the same key.
    </p>

    <h2>The team of the plan</h2>
    <p>
      skillsaw can file the issues of a knowledge base in Kiln:
      <code>tracker set --kind kiln --space KLN</code>. When
      <code>links.json</code>
      names a Kiln team that is not your team, Kiln does not import the plan. The kind
      <code>kiln</code>
      comes in a release of skillsaw that is not out yet.
    </p>
  </article>
</template>
