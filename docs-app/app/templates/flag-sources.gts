import { codeSample } from 'docs-app/code-sample'
import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import { LatticeGrid } from '@ember-lattice/ember'

/** The three levels of a flag source. */
const LEVELS = [
  {
    level: 'No flag provider',
    sources: 'GitHub deployments',
    gets: 'Live is the first good production deployment after the merge.',
  },
  {
    level: 'Read only',
    sources: 'Waffle, LaunchDarkly, Unleash, GrowthBook, Statsig, Vercel Flags',
    gets: 'The steps of each flag. Kiln adds Live after 24 hours at 100%.',
  },
  {
    level: 'Control',
    sources: 'Benchdog',
    gets: 'The full audit log with the halts. Kiln can step and halt a rollout.',
  },
]

/** Each flag provider, its level and the state of its adapter. */
const PROVIDERS = [
  { source: 'Benchdog', level: 'Control', halts: 'Yes', adapter: 'Built' },
  { source: 'Waffle', level: 'Read only, polled', halts: 'No', adapter: 'Built' },
  { source: 'LaunchDarkly', level: 'Read only', halts: 'No', adapter: 'In review' },
  { source: 'Unleash', level: 'Read only', halts: 'No', adapter: 'In review' },
  { source: 'GrowthBook', level: 'Read only', halts: 'No', adapter: 'In review' },
  { source: 'Statsig', level: 'Read only', halts: 'No', adapter: 'In review' },
  { source: 'Vercel Flags', level: 'Read only', halts: 'No', adapter: 'In review' },
  { source: 'GitHub deployments', level: 'No flag provider', halts: 'No', adapter: 'Built' },
]

/** The settings of the flag sources, as Till reads them. */
const SETTINGS = [
  {
    name: 'KILN_FLAGS_ENVIRONMENT',
    kind: 'Server',
    use: 'The environment of the provider that users see. The default is production.',
  },
  { name: 'KILN_BENCHDOG_URL', kind: 'Server', use: 'The URL of the Benchdog admin API.' },
  { name: 'KILN_BENCHDOG_TOKEN', kind: 'Secret', use: 'The token of the Benchdog admin API.' },
  {
    name: 'KILN_WAFFLE_DATABASE_URL',
    kind: 'Secret',
    use: 'The read-only Postgres role on the database of the Django app.',
  },
  {
    name: 'KILN_WAFFLE_URL',
    kind: 'Server',
    use: 'Or the URL of the Kiln JSON view in the Django app.',
  },
  { name: 'KILN_WAFFLE_TOKEN', kind: 'Secret', use: 'The token of that JSON view.' },
  { name: 'KILN_LAUNCHDARKLY_TOKEN', kind: 'Secret', use: 'The LaunchDarkly API access token.' },
  {
    name: 'KILN_LAUNCHDARKLY_PROJECT',
    kind: 'Server',
    use: 'The key of the LaunchDarkly project.',
  },
  { name: 'KILN_UNLEASH_URL', kind: 'Server', use: 'The URL of the Unleash server.' },
  { name: 'KILN_UNLEASH_TOKEN', kind: 'Secret', use: 'The Unleash admin API token.' },
  {
    name: 'KILN_GROWTHBOOK_URL',
    kind: 'Server',
    use: 'The URL of the GrowthBook API. The default is https://api.growthbook.io.',
  },
  { name: 'KILN_GROWTHBOOK_TOKEN', kind: 'Secret', use: 'The GrowthBook API key.' },
  { name: 'KILN_STATSIG_TOKEN', kind: 'Secret', use: 'The Statsig Console API key.' },
  { name: 'KILN_VERCEL_TOKEN', kind: 'Secret', use: 'The Vercel access token.' },
  { name: 'KILN_VERCEL_PROJECT', kind: 'Server', use: 'The Vercel project of the flags.' },
  {
    name: 'KILN_VERCEL_TEAM',
    kind: 'Server',
    use: 'The Vercel team of the project, if it has one.',
  },
]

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
    <div class='guide-grid'>
      <LatticeGrid @data={{LEVELS}} @label='The levels of a flag source' @rowHeight='auto' as |g|>
        <g.Column @id='level' @label='Level' @size={{150}} />
        <g.Column @id='sources' @label='Sources' @size={{220}} @flex={{1}} />
        <g.Column @id='gets' @label='What Kiln gets' @size={{260}} @flex={{1}} />
      </LatticeGrid>
    </div>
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
    <pre tabindex='0'>{{codeSample 'sql' SQL}}</pre>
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
    <pre tabindex='0'>{{codeSample 'python' VIEW}}</pre>
    <p>
      Add a URL for it, for example
      <code>path("kiln/waffle/", kiln_waffle)</code>. Use HTTPS, and keep the token secret.
    </p>

    <h2>The providers</h2>
    <div class='guide-grid'>
      <LatticeGrid @data={{PROVIDERS}} @label='The flag providers' @rowHeight='auto' as |g|>
        <g.Column @id='source' @label='Source' @size={{180}} @flex={{1}} />
        <g.Column @id='level' @label='Level' @size={{170}} @flex={{1}} />
        <g.Column @id='halts' @label='Halts' @size={{70}} />
        <g.Column @id='adapter' @label='Adapter' @size={{100}} />
      </LatticeGrid>
    </div>

    <h2>Settings</h2>
    <p>
      Kiln reads these settings with
      <a href='https://ember-workbench.dev/till/'>Till</a>. A secret stays on the Kiln server, and
      the app never gets it. Kiln reads a source only when all of its keys are set.
    </p>
    <div class='guide-grid'>
      <LatticeGrid @data={{SETTINGS}} @label='The flag source settings' @rowHeight='auto' as |g|>
        <g.Column @id='name' @label='Name' @size={{280}}>
          <:cell as |c|><code>{{c.data.name}}</code></:cell>
        </g.Column>
        <g.Column @id='kind' @label='Kind' @size={{80}} />
        <g.Column @id='use' @label='What it is for' @size={{260}} @flex={{1}} />
      </LatticeGrid>
    </div>
    <p>
      Kiln reads each answer of a provider as a
      <a href='https://ember-workbench.dev/millwork/'>Millwork</a>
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
