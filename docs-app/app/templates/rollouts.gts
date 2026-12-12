import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import { MOCKUPS } from 'docs-app/pages'

/** Benchdog flags, guarded rollouts and the Live state (FR-2, FR-3, FR-18 to FR-20, WI-18). */
<template>
  <article class='guide-prose'>
    <h1>Rollouts and the Live state</h1>
    <GuideStatus @state='In progress'>The server moves issues to In release and Live, files OPS
      issues, and sends the metrics of each variation. It waits for the guards of Benchdog, and it
      is not deployed.</GuideStatus>
    <p>
      Benchdog is the feature flag tool of Ember Workbench. In the tracker, each feature goes out
      behind a flag. The flag tells Kiln when the work is in the hands of the users. The field Flag
      of an issue holds the key of its flag. The issue panel shows it.
    </p>
    <p>
      Benchdog is not the only source. Kiln also reads Waffle and other flag providers read only.
      With no flag provider, it reads your GitHub deployments. Read
      <LinkTo @route='flag-sources'>Flag sources</LinkTo>.
    </p>

    <h2>Done is not the end</h2>
    <p>A merge moves an issue to Done. Two more states follow:</p>
    <ol>
      <li>
        The first rollout step over 0% in production moves the merged issues of the flag to In
        release. An issue that has not merged stays where it is.
      </li>
      <li>
        The flag stays at 100% in production for 24 hours with no halt. Then Benchdog writes
        <code>rollout.completed</code>, and Kiln moves the issues to Live. For another flag
        provider, Kiln adds Live itself after 24 hours at 100%.
      </li>
    </ol>
    <p>
      Each move has the time of the event of Benchdog, and its history names Benchdog. A person
      cannot move an issue to In release or Live. A halt moves no issue, so the halt stays in the
      ship time from the merge to Live.
    </p>
    <p>
      A read-only flag provider, such as Waffle, has no
      <code>rollout.completed</code>. The poll of the flags moves its issues: to In release at the
      first step, and to Live after 24 hours at 100%.
    </p>

    <h2>Connect Benchdog</h2>
    <ol>
      <li>In Benchdog, add a webhook audit sink to
        <code>https://&lt;your Kiln server&gt;/hooks/benchdog</code>.</li>
      <li>Set its secret in
        <code>KILN_BENCHDOG_WEBHOOK_SECRET</code>
        of the Kiln server.</li>
    </ol>
    <p>
      The sink signs each entry with
      <code>x-benchdog-signature</code>. Kiln answers 401 to an entry with a wrong signature, and
      does nothing with it. With no secret, Kiln refuses each entry. Kiln uses only the entries of
      the environment of the flags, usually
      <code>production</code>.
    </p>

    <h2>Guarded rollouts</h2>
    <p>
      Each minute, Kiln sends counters and timings for each variation of its own flags: the client
      errors and the time of each route change. The server sends them to Benchdog. A guard of
      Benchdog compares the variation to the control. A breach halts the rollout.
    </p>

    <h2>Issues in the team OPS</h2>
    <ul>
      <li>
        A halted rollout files one issue in the team OPS, in Triage, with the priority Urgent. While
        that issue is open, a second breach of the same flag files no new issue.
      </li>
      <li>A stale flag files one issue in the Backlog, with 1 point: remove the flag.</li>
      <li>
        The owners of the Kiln server are members of the team OPS. The Issues page opens one team,
        the first of a person, and OPS comes last. So an owner with another team does not see OPS on
        the Issues page yet. Operate shows the open OPS issues.
      </li>
      <li>
        A halt from the controls of Operate is the decision of an owner. It files no issue.
      </li>
    </ul>
    <p>
      Operate shows the open issues that Benchdog filed. Read
      <LinkTo @route='operate'>Operate and the flag sources</LinkTo>, or see the
      <a href='{{MOCKUPS}}operate.html'>mock-up of Operate</a>.
    </p>

    <h2>Next</h2>
    <p>
      The audit log of Benchdog also gives the cycle of each feature. Read
      <LinkTo @route='feature-cycles'>Feature cycles and predictions</LinkTo>.
    </p>
  </article>
</template>
