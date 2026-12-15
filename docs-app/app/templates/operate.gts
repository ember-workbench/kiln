import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** Operate and the flag sources (Kiln Tracker FR-2, FR-3 and WI-6). */
<template>
  <article class='guide-prose'>
    <h1>Operate and the flag sources</h1>
    <GuideStatus @state='In progress'>Operate and the flag sources are built, behind the flag
      tracker.operate. The guard metrics and the issues of Benchdog are not built. The Benchdog in
      the Kiln server is built, and it is not deployed.</GuideStatus>
    <p>
      Operate shows the feature flags of each environment, the rollout that runs now, the audit log
      of Benchdog and the flag sources. Only owners see it. Another user sees "Owners only" and no
      flag.
    </p>

    <h2>Open Operate</h2>
    <ol>
      <li>Ask an owner of the Kiln server to turn on the flag
        <code>tracker.operate</code>
        for you.</li>
      <li>Click <strong>Operate</strong> in the bar of Kiln.</li>
      <li>Select an environment, for example <code>production</code>.</li>
    </ol>
    <p>
      The table shows each flag, its source, who gets it and its state. A flag that gives each actor
      the same value for 30 days is stale.
    </p>
    <p>
      The card "Issues that Benchdog filed" shows the open issues of the halts and the stale flags,
      the newest first. Read
      <LinkTo @route='rollouts'>Rollouts and the Live state</LinkTo>.
    </p>

    <h2>Control a Benchdog rollout</h2>
    <p>
      A Benchdog rollout goes up the steps 5%, 25%, 50% and 100%. After 24 hours at 100% with no
      halt, the flag is Live. In production, the card "Health of the rollout" has the controls:
    </p>
    <ul>
      <li><strong>Step to 50%</strong> moves the rollout to its next step.</li>
      <li><strong>Halt the rollout</strong> turns the flag off for each actor.</li>
      <li><strong>Start again at 5%</strong>
        starts a halted rollout again. Fix the cause first.</li>
    </ul>
    <p>
      The Kiln server makes each change with the admin API of Benchdog. The reason of the audit
      entry names the owner who clicked.
    </p>

    <h2>The three levels of a flag source</h2>
    <ul>
      <li><strong>Control</strong>: Benchdog. Kiln reads each flag and its audit log, and it can
        step, halt and start a rollout again.</li>
      <li><strong>Read only</strong>: Waffle, LaunchDarkly, Unleash, GrowthBook, Statsig and Vercel
        Flags. Kiln shows each flag and a link to the provider. It cannot change a flag.</li>
      <li><strong>No flag</strong>: the GitHub deployments. Live is the first good production
        deployment after the merge.</li>
    </ul>

    <h2>Connect a flag source</h2>
    <p>
      Set the keys of the source on the Kiln server. The tokens and the database URLs stay on the
      server. The app never gets them.
    </p>
    <ul>
      <li>Benchdog: <code>KILN_BENCHDOG_URL</code> and <code>KILN_BENCHDOG_TOKEN</code>.</li>
      <li>Waffle by SQL:
        <code>KILN_WAFFLE_DATABASE_URL</code>, with a role that can only read
        <code>waffle_flag</code>,
        <code>waffle_switch</code>
        and
        <code>waffle_sample</code>.</li>
      <li>Waffle by the Kiln JSON view:
        <code>KILN_WAFFLE_URL</code>
        and
        <code>KILN_WAFFLE_TOKEN</code>.</li>
      <li>The link to the Django admin: <code>KILN_WAFFLE_ADMIN_URL</code>.</li>
      <li>
        The owners: the team
        <code>kiln-admins</code>
        of the GitHub org, and the owners of the org. To make a person an owner, add the person to
        <code>kiln-admins</code>. To remove an owner, remove the person from the team. The role ends
        within 5 minutes.
      </li>
    </ul>

    <h2>Use the Benchdog in the Kiln server</h2>
    <p>
      The Kiln server has a Benchdog of its own. It serves the admin API at
      <code>/benchdog/api</code>
      and the Benchdog dashboard at
      <code>/benchdog/</code>, on the Postgres of Kiln. To use it:
    </p>
    <ol>
      <li>
        Set
        <code>KILN_PUBLIC_URL</code>
        to the URL of the server, for example
        <code>https://kiln-api.example.com</code>.
      </li>
      <li>
        Set
        <code>KILN_BENCHDOG_URL</code>
        to
        <code>&lt;KILN_PUBLIC_URL&gt;/benchdog/api</code>. Kiln then calls its own Benchdog in the
        process, and no call goes over the network.
      </li>
      <li>
        Set
        <code>KILN_BENCHDOG_TOKEN</code>
        to a long random value. It is the token of the server itself.
      </li>
      <li>
        Set
        <code>KILN_CLIENT_ID</code>
        and
        <code>KILN_CLIENT_SECRET</code>
        of the Kiln GitHub App. Add
        <code>&lt;KILN_PUBLIC_URL&gt;/benchdog/callback</code>
        as a callback URL of the app.
      </li>
      <li>
        Open
        <code>/benchdog/</code>
        and sign in with GitHub. Owners can change each flag.
      </li>
    </ol>
    <p>
      The teams of the GitHub org give the roles of the dashboard. The dashboard does not change
      them:
    </p>
    <ul>
      <li><code>benchdog-admins</code>: admin. An owner of the org is an admin too.</li>
      <li><code>benchdog-approvers</code>: approver.</li>
      <li><code>benchdog-editors</code>: editor.</li>
      <li><code>benchdog-viewers</code>: viewer.</li>
      <li><code>kiln-admins</code>: the owners of Kiln. An owner has each permission of the
        dashboard.</li>
    </ul>
    <p>
      A person in two teams gets the higher role. The server reads the teams with a token of the
      Kiln GitHub App: set
      <code>KILN_APP_ID</code>
      and
      <code>KILN_PRIVATE_KEY</code>, and install the app on the org with the organization permission
      Members: read.
    </p>
    <p>
      Each change in the dashboard goes to the audit log, and the server reads each entry at once. A
      rollout step moves the issues of the flag. You do not need
      <code>KILN_BENCHDOG_WEBHOOK_SECRET</code>
      for this Benchdog.
    </p>
    <p>
      Waffle, LaunchDarkly, Statsig and GrowthBook keep no history that Kiln can read. A cron job of
      the server polls them every 5 minutes, and Postgres keeps the changes. Set
      <code>CRON_SECRET</code>
      on the Vercel project. A cron job every 5 minutes needs the Pro plan of Vercel.
    </p>

    <h2>Next</h2>
    <p>
      Read
      <LinkTo @route='rollouts'>Rollouts and the Live state</LinkTo>.
    </p>
  </article>
</template>
