import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** A Kiln server of your own (FR-30, WI-26). */
<template>
  <article class='guide-prose'>
    <h1>Run your own server</h1>
    <GuideStatus @state='In progress'>
      Releases publish the web app, server and auth worker images, plus a Helm chart. The desktop
      app cannot use a tracker server yet.
    </GuideStatus>
    <p>
      The Kiln server runs on Vercel with Neon. You can also run it on your own computer or server,
      with any Postgres. One Node process serves the routes and the rooms of the teams on one port.
    </p>

    <h2>Install a release with Helm</h2>
    <p>
      Each successful tagged release publishes Linux amd64 and arm64 images to GitHub Container
      Registry. The Helm chart serves the main web app and includes the tracker server, an optional
      auth worker and optional Postgres. It can also use an external database.
    </p>
    <pre><code>helm upgrade --install kiln oci://ghcr.io/joegaudet/charts/kiln --version
        &lt;release-version&gt; --namespace kiln --create-namespace -f values.yaml</code></pre>
    <p>
      Create the Kubernetes Secrets before installation. External Secrets can create them. Optional
      ingress settings support separate hosts, TLS and annotations for each service. The tracker
      ingress must allow WebSockets.
    </p>
    <p>
      The frontend can serve the complete app through one HTTPS host. It forwards
      <code>/identity</code>
      to the auth worker and
      <code>/api</code>
      to the tracker. Nginx provides the frontend CSP header. The image needs no installation
      hostname at build time.
    </p>
    <p>
      Set
      <code>postgresql.enabled: false</code>
      to use an existing database. Supply its URL through a Secret. CNPG Secrets can use
      <code>server.extraEnv</code>
      key references. For bundled Postgres,
      <code>postgresql.storage.className</code>
      selects the storage class.
    </p>
    <p>
      See
      <a href='https://github.com/joegaudet/kiln/tree/main/charts/kiln'>the chart instructions and
        values</a>
      for credentials, database settings and ingress examples. The chart version has no
      <code>v</code>; image tags include it.
    </p>
    <pre><code>docker pull ghcr.io/joegaudet/kiln-frontend:v&lt;release-version&gt; docker pull
        ghcr.io/joegaudet/kiln-server:v&lt;release-version&gt; docker pull
        ghcr.io/joegaudet/kiln-worker:v&lt;release-version&gt;</code></pre>

    <h2>Start it with Docker Compose</h2>
    <p>You need Docker and a clone of the Kiln repo. From the root of the repo:</p>
    <pre><code>docker compose -f server/compose.yaml up</code></pre>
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
        <code>KILN_OWNERS</code>: the GitHub logins of the first owners, with commas. At the start,
        the server gives each login the role
        <code>owner</code>. It never removes one.
        <code>KILN_OWNERS</code>
        only adds owner grants at the start: to remove an owner, remove the login from
        <code>KILN_OWNERS</code>
        and revoke the grant on the Access page of the Benchdog dashboard.
      </li>
      <li>
        <code>KILN_PUBLIC_URL</code>,
        <code>KILN_CLIENT_ID</code>
        and
        <code>KILN_CLIENT_SECRET</code>: the Benchdog dashboard at
        <code>/benchdog/</code>
        and its sign-in.
      </li>
      <li>
        <code>CRON_SECRET</code>: with a value, the server polls the flag sources each 5 minutes.
      </li>
      <li><code>KILN_GITHUB_WEBHOOK_SECRET</code>: pull requests move issues.</li>
      <li><code>KILN_WEBHOOK_KEY</code>: the webhooks out of the teams.</li>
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
    <pre><code>docker build -f server/Dockerfile -t kiln-server .</code></pre>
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

    <h2>Who can do what</h2>
    <p>
      Benchdog Authz decides each access of the server: the routes of Kiln and the Benchdog
      dashboard. Each role is a grant in the database. See
      <LinkTo @route='teams-roles'>Teams, roles and webhooks</LinkTo>.
    </p>
  </article>
</template>
