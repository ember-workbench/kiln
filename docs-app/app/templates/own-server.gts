import { codeSample } from 'docs-app/code-sample'
import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** A Kiln server of your own (FR-30, WI-26). */
<template>
  <article class='guide-prose'>
    <h1>Run your own server</h1>
    <GuideStatus @state='In progress'>
      The Docker image, the Compose file and till.yml are built. No release publishes the image, and
      the desktop app cannot use a server yet.
    </GuideStatus>
    <p>
      The Kiln server runs on Vercel with Neon. You can also run it on your own computer or server,
      with any Postgres. One Node process serves the routes and the rooms of the teams on one port.
    </p>

    <h2>Start it with Docker Compose</h2>
    <p>You need Docker and a clone of the Kiln repo. From the root of the repo:</p>
    <pre tabindex='0'>{{codeSample 'shell' 'docker compose -f server/compose.yaml up'}}</pre>
    <ul>
      <li>Postgres starts first. The server waits until Postgres is ready.</li>
      <li>The server runs the migrations, then it listens on port 3000.</li>
      <li>Open <code>http://localhost:3000/health</code>. The answer names the last migration.</li>
    </ul>

    <h2>The settings</h2>
    <p>
      <code>server/till.yml</code>
      lists each setting of the server and of the flag sources. Give the secrets in the environment
      or in a
      <code>.env</code>
      file next to
      <code>compose.yaml</code>. Do not write a secret into
      <code>till.yml</code>.
    </p>
    <ul>
      <li>
        <code>KILN_ALLOWED_ORIGINS</code>: the origins of your PWA and
        <code>kiln://app</code>, with commas.
      </li>
      <li>
        <code>KILN_GITHUB_ORG</code>: the GitHub org whose teams give the roles. The default is
        <code>Ember-Workbench</code>.
        <code>KILN_TEAM_PREFIX</code>
        (<code>kiln-</code>) and
        <code>KILN_BENCHDOG_TEAM_PREFIX</code>
        (<code>benchdog-</code>) are the starts of the team names. The pull requests in the repos of
        this org move issues.
      </li>
      <li>
        <code>KILN_APP_ID</code>
        and
        <code>KILN_PRIVATE_KEY</code>: the App ID and the private key of your Kiln GitHub App. The
        server reads the teams with a token of the app. Install the app on the org with the
        organization permission Members: read. With no ID or no key, nobody has a role.
      </li>
      <li>
        <code>KILN_CLIENT_ID</code>
        and
        <code>KILN_CLIENT_SECRET</code>: the client ID and the client secret of your Kiln GitHub
        App. Use the same app as your auth worker. The server checks each sign-in with them. Set
        both.
      </li>
      <li>
        <code>KILN_PUBLIC_URL</code>: with the client ID and the client secret, the Benchdog
        dashboard at
        <code>/benchdog/</code>
        and its sign-in.
      </li>
      <li>
        <code>CRON_SECRET</code>: with a value, the server polls the flag sources each 5 minutes.
      </li>
      <li><code>KILN_GITHUB_WEBHOOK_SECRET</code>: pull requests move issues.</li>
      <li><code>KILN_WEBHOOK_KEY</code>: the webhooks out of the teams.</li>
      <li>
        <code>KILN_HOST_ISSUER</code>: the https origin of a host app that signs a person in and
        calls the server with its own signed token. With no value, the server accepts no such token.
      </li>
      <li>
        <code>KILN_ROLE_APPS</code>: the names of other apps, with commas. Each app gets three
        roles:
        <code>&lt;app&gt;-owner</code>,
        <code>&lt;app&gt;-editor</code>
        and
        <code>&lt;app&gt;-member</code>.
      </li>
      <li>
        <code>KILN_ROLE_APP_SECRETS</code>: a secret for each app, as
        <code>&lt;app&gt;=&lt;secret&gt;</code>
        with commas. The server of the app sends it to
        <code>GET /service/roles/&lt;login&gt;?app=&lt;app&gt;</code>
        and gets the roles of a person.
      </li>
    </ul>

    <h2>Use Neon, Supabase or another Postgres</h2>
    <p>
      Set
      <code>KILN_DATABASE_URL</code>
      to the URL of your database, and remove the Postgres service of the Compose file. Kiln finds
      Neon and Supabase by the host of the URL. See
      <LinkTo @route='database'>The database</LinkTo>
      for TLS and the pooler. The Postgres of the Compose file has no certificate, so the file sets
      <code>KILN_DATABASE_TLS: 'off'</code>. Use TLS for each Postgres on another computer.
    </p>

    <h2>Point Kiln at your server</h2>
    <ul>
      <li>
        The PWA: build it with
        <code>KILN_TRACKER_SERVER</code>
        set to the URL of your server. Add the origin of the PWA to
        <code>KILN_ALLOWED_ORIGINS</code>.
      </li>
      <li>The desktop app does not use a tracker server yet.</li>
    </ul>

    <h2>Build the image alone</h2>
    <pre tabindex='0'>{{codeSample
        'shell'
        'docker build -f server/Dockerfile -t kiln-server .'
      }}</pre>
    <p>
      The image runs
      <code>node main.mjs</code>
      as the user
      <code>node</code>. It has no
      <code>node_modules</code>: esbuild puts the server and each dependency into one file. The
      files of the Benchdog dashboard are in
      <code>/kiln/dashboard</code>, and
      <code>KILN_BENCHDOG_DASHBOARD_DIR</code>
      names that folder.
    </p>

    <h2>Turn on Benchdog Observe</h2>
    <p>
      Benchdog Observe shows the traces, the logs, the errors and the page data of Kiln in the
      Benchdog dashboard at
      <code>/benchdog/</code>. You need ClickHouse and the OTel Collector of Benchdog. Each setting
      is off by default, and Kiln works with no setting.
    </p>
    <ul>
      <li>
        <code>KILN_OTLP_ENDPOINT</code>: the OTLP/HTTP URL of the Collector, such as
        <code>http://collector:4318</code>. The server sends a span for each request and each query,
        its log lines, and each error. Set the same key on the auth worker.
      </li>
      <li>
        <code>KILN_OBSERVE_CLICKHOUSE_URL</code>: the URL of ClickHouse with its user and password,
        such as
        <code>http://benchdog:&lt;password&gt;@clickhouse:8123</code>. It is a secret. The Observe
        pages of the dashboard read it. The roles of the dashboard decide who sees the pages.
      </li>
      <li>
        The PWA: build it with
        <code>KILN_OTLP_ENDPOINT</code>
        set to the public URL of the Collector. The PWA sends page views, web vitals and errors,
        with no ID and no cookie. Add the origin of the PWA to the CORS origins of the Collector.
      </li>
    </ul>
    <p>
      The server and the worker remove each token, cookie and secret before a record leaves. The
      span of a request has its path, and never its query.
    </p>

    <h2>Who can do what</h2>
    <p>
      Benchdog Authz decides each access of the server: the routes of Kiln and the Benchdog
      dashboard. The teams of the GitHub org give the roles. To give access, add the person to a
      team of the org. See
      <LinkTo @route='teams-roles'>Teams, roles and webhooks</LinkTo>.
    </p>
  </article>
</template>
