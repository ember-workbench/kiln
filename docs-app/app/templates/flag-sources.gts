import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** The read-only role for `wafflePostgres`. */
const SQL = `-- https://www.postgresql.org/docs/current/sql-grant.html
CREATE ROLE kiln_waffle LOGIN PASSWORD 'change-me';
ALTER ROLE kiln_waffle SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE app TO kiln_waffle;
GRANT USAGE ON SCHEMA public TO kiln_waffle;
GRANT SELECT ON waffle_flag, waffle_switch, waffle_sample TO kiln_waffle;`

/**
 * The Kiln view for `waffleHttp`: about 20 lines in the Django app. The model helpers are in
 * https://github.com/django-waffle/django-waffle/blob/master/waffle/__init__.py.
 */
const VIEW = `# https://docs.djangoproject.com/en/stable/ref/request-response/
import hmac

from django.conf import settings
from django.http import HttpResponse, JsonResponse
from django.views.decorators.http import require_GET
from waffle import get_waffle_flag_model, get_waffle_sample_model, get_waffle_switch_model


@require_GET
def kiln_waffle(request):
    expected = f"Bearer {settings.KILN_WAFFLE_TOKEN}"
    given = request.headers.get("Authorization", "")
    if not hmac.compare_digest(given.encode(), expected.encode()):
        return HttpResponse(status=401)
    return JsonResponse({
        "flags": list(get_waffle_flag_model().objects.values("name", "everyone", "percent")),
        "switches": list(get_waffle_switch_model().objects.values("name", "active")),
        "samples": list(get_waffle_sample_model().objects.values("name", "percent")),
    })`

/** The flag sources of the tracker: Benchdog, Waffle, the other providers and GitHub (ADR-0008). */
<template>
  <article class='guide-prose'>
    <h1>Flag sources</h1>
    <GuideStatus @state='In progress'>
      The engine reads Benchdog, Waffle, GitHub deployments, LaunchDarkly, Unleash, GrowthBook,
      Statsig and Vercel Flags. The server and Operate read the sources. The server is not deployed.
    </GuideStatus>
    <p>
      The tracker makes the cycle of a feature from its flag in production. The package @kiln/flags
      reads that flag from your flag provider. With no provider, it reads your GitHub deployments.
    </p>

    <h2>Three levels</h2>
    <table>
      <thead><tr><th>Level</th><th>Sources</th><th>What Kiln gets</th></tr></thead>
      <tbody>
        <tr>
          <td>No flag provider</td>
          <td>GitHub deployments</td>
          <td>Live is the first good production deployment after the merge.</td>
        </tr>
        <tr>
          <td>Read only</td>
          <td>Waffle, LaunchDarkly, Unleash, GrowthBook, Statsig, Vercel Flags</td>
          <td>The steps of each flag. Kiln adds Live after 24 hours at 100%.</td>
        </tr>
        <tr>
          <td>Control</td>
          <td>Benchdog</td>
          <td>The full audit log with the halts. Kiln can step and halt a rollout.</td>
        </tr>
      </tbody>
    </table>
    <p>
      For a read-only provider, Operate will show the flags read only, with a link to the provider.
      For Benchdog, Operate will show the step controls.
    </p>

    <h2>No flag provider: GitHub deployments</h2>
    <p>
      Kiln reads the deployments of the repo and the state of each one. The first deployment to
      <code>production</code>
      with the state
      <code>success</code>
      after the merge is the Live time. The rollout and the bake are 0 days, and there are no halts.
    </p>

    <h2>Waffle</h2>
    <p>
      <a href='https://github.com/django-waffle/django-waffle'>django-waffle</a>
      keeps flags, switches and samples in three tables. It keeps no history, so Kiln polls the
      tables and makes the steps from the changes. The history starts at the first poll.
    </p>
    <p>
      Kiln counts only the share of all users: the
      <code>percent</code>
      of a flag, or Everyone Yes. Testing, staff, groups and named users do not count. Each key has
      a prefix:
      <code>flag:</code>,
      <code>switch:</code>
      or
      <code>sample:</code>.
    </p>
    <p>Give Kiln read access in one of two ways.</p>

    <h3>A read-only Postgres role</h3>
    <p>
      Make a role that can read only the three tables. The engine function
      <code>wafflePostgres</code>
      reads them with your query function.
    </p>
    <pre><code>{{SQL}}</code></pre>
    <p>
      A custom Waffle model (<code>WAFFLE_FLAG_MODEL</code>
      and the others) has a different table. Give its name in the
      <code>tables</code>
      option.
    </p>

    <h3>A JSON view in the Django app</h3>
    <p>
      Add this view to your Django app, and set
      <code>KILN_WAFFLE_TOKEN</code>
      in the settings. The engine function
      <code>waffleHttp</code>
      reads it with the header
      <code>Authorization: Bearer</code>
      and the token.
    </p>
    <pre><code>{{VIEW}}</code></pre>
    <p>
      Add a URL for it, for example
      <code>path("kiln/waffle/", kiln_waffle)</code>. Use HTTPS, and keep the token secret.
    </p>

    <h2>The providers</h2>
    <table>
      <thead>
        <tr><th>Source</th><th>Level</th><th>Halts</th><th>Adapter</th></tr>
      </thead>
      <tbody>
        <tr><td>Benchdog</td><td>Control</td><td>Yes</td><td>Built</td></tr>
        <tr><td>Waffle</td><td>Read only, polled</td><td>No</td><td>Built</td></tr>
        <tr><td>LaunchDarkly</td><td>Read only</td><td>No</td><td>In review</td></tr>
        <tr><td>Unleash</td><td>Read only</td><td>No</td><td>In review</td></tr>
        <tr><td>GrowthBook</td><td>Read only</td><td>No</td><td>In review</td></tr>
        <tr><td>Statsig</td><td>Read only</td><td>No</td><td>In review</td></tr>
        <tr><td>Vercel Flags</td><td>Read only</td><td>No</td><td>In review</td></tr>
        <tr><td>GitHub deployments</td><td>No flag provider</td><td>No</td><td>Built</td></tr>
      </tbody>
    </table>

    <h2>Settings</h2>
    <p>
      Kiln reads these settings with
      <a href='https://joegaudet.com/till/'>Till</a>. A secret stays on the Kiln server, and the app
      never gets it. Kiln reads a source only when all of its keys are set.
    </p>
    <table>
      <thead><tr><th>Name</th><th>Kind</th><th>What it is for</th></tr></thead>
      <tbody>
        <tr><td><code>KILN_FLAGS_ENVIRONMENT</code></td><td>Server</td><td>The environment of the
            provider that users see. The default is production.</td></tr>
        <tr><td><code>KILN_BENCHDOG_URL</code></td><td>Server</td><td>The URL of the Benchdog admin
            API.</td></tr>
        <tr><td><code>KILN_BENCHDOG_TOKEN</code></td><td>Secret</td><td>The token of the Benchdog
            admin API.</td></tr>
        <tr><td><code>KILN_WAFFLE_DATABASE_URL</code></td><td>Secret</td><td>The read-only Postgres
            role on the database of the Django app.</td></tr>
        <tr><td><code>KILN_WAFFLE_URL</code></td><td>Server</td><td>Or the URL of the Kiln JSON view
            in the Django app.</td></tr>
        <tr><td><code>KILN_WAFFLE_TOKEN</code></td><td>Secret</td><td>The token of that JSON view.</td></tr>
        <tr><td><code>KILN_LAUNCHDARKLY_TOKEN</code></td><td>Secret</td><td>The LaunchDarkly API
            access token.</td></tr>
        <tr><td><code>KILN_LAUNCHDARKLY_PROJECT</code></td><td>Server</td><td>The key of the
            LaunchDarkly project.</td></tr>
        <tr><td><code>KILN_UNLEASH_URL</code></td><td>Server</td><td>The URL of the Unleash server.</td></tr>
        <tr><td><code>KILN_UNLEASH_TOKEN</code></td><td>Secret</td><td>The Unleash admin API token.</td></tr>
        <tr><td><code>KILN_GROWTHBOOK_URL</code></td><td>Server</td><td>The URL of the GrowthBook
            API. The default is https://api.growthbook.io.</td></tr>
        <tr><td><code>KILN_GROWTHBOOK_TOKEN</code></td><td>Secret</td><td>The GrowthBook API key.</td></tr>
        <tr><td><code>KILN_STATSIG_TOKEN</code></td><td>Secret</td><td>The Statsig Console API key.</td></tr>
        <tr><td><code>KILN_VERCEL_TOKEN</code></td><td>Secret</td><td>The Vercel access token.</td></tr>
        <tr><td><code>KILN_VERCEL_PROJECT</code></td><td>Server</td><td>The Vercel project of the
            flags.</td></tr>
        <tr><td><code>KILN_VERCEL_TEAM</code></td><td>Server</td><td>The Vercel team of the project,
            if it has one.</td></tr>
      </tbody>
    </table>
    <p>
      Kiln reads each answer of a provider as a
      <a href='https://joegaudet.com/millwork/'>Millwork</a>
      value. When an answer does not have the expected shape, Kiln refuses it, and the error names
      the provider.
    </p>

    <h2>Halts and the halt rate</h2>
    <p>
      Only Benchdog tells Kiln about the halts of a guard. When some features use a source with no
      halts, Insights will show the coverage next to the halt rate. For example: "Halts from 36 of
      40 features." The rate then counts only those 36 features.
    </p>

    <h2>Why not OpenFeature</h2>
    <p>
      OpenFeature is a standard for the value of a flag for one user. It has no history of a
      rollout, so it cannot give the steps, the halts or the Live time.
    </p>
    <p>
      Read how Kiln uses the cycle in
      <LinkTo @route='rollouts'>Rollouts and the Live state</LinkTo>
      and
      <LinkTo @route='feature-cycles'>Feature cycles and predictions</LinkTo>.
    </p>
  </article>
</template>
