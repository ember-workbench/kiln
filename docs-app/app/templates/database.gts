import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'
import { LatticeGrid } from '@ember-lattice/ember'

const SETTINGS = [
  {
    names: ['KILN_DATABASE_URL'],
    sets: 'The URL of the database. With a pooler, the pooled URL. You must set it.',
  },
  {
    names: ['KILN_DATABASE_DIRECT_URL'],
    sets: 'The URL of the migrations. Kiln finds it for Neon and Supabase.',
  },
  { names: ['KILN_DATABASE_TLS'], sets: 'verify (the default), no-verify or off.' },
  {
    names: ['KILN_DATABASE_CA', 'KILN_DATABASE_CA_FILE'],
    sets: 'The CA certificate in PEM. Supabase needs it.',
  },
  {
    names: ['KILN_DATABASE_POOL_MODE'],
    sets: 'session or transaction, for a pooler that Kiln does not know.',
  },
  { names: ['KILN_DATABASE_POOL_MAX'], sets: 'The number of connections. The default is 10.' },
  {
    names: ['KILN_DATABASE_CONNECT_TIMEOUT_MS'],
    sets: 'The time limit of a connection. The default is 10,000 ms.',
  },
]

const variable = (row: (typeof SETTINGS)[number]) => row.names.join(' or ')

/** The database of the Kiln server: Neon, Supabase or a Postgres server (WI-34, FR-30). */
<template>
  <article class='guide-prose'>
    <h1>The database</h1>
    <GuideStatus @state='In progress'>
      The Kiln server keeps the key ledger and the projection. The server is not deployed.
    </GuideStatus>
    <p>
      The Kiln server of the tracker keeps its data in Postgres. The package @kiln/db connects to
      Neon, to Supabase, or to a Postgres server of your own. It runs the migrations, and it keeps
      the key ledger of
      <LinkTo @route='issues'>issues and keys</LinkTo>.
    </p>
    <p>
      The documents of the teams are the source of the data. After each change of a team document,
      the server writes the team, its issues, the relations and the changes of state into the tables
      <code>tracker_teams</code>,
      <code>tracker_issues</code>,
      <code>tracker_relations</code>
      and
      <code>tracker_state_changes</code>. Only the server writes these tables. The export reads
      them.
    </p>

    <h2>The settings</h2>
    <p>Kiln reads its database settings from these environment variables:</p>
    <div class='guide-grid'>
      <LatticeGrid @data={{SETTINGS}} @label='The database settings' @rowHeight='auto' as |g|>
        <g.Column @id='variable' @label='Variable' @size={{300}} @flex={{1}} @value={{variable}}>
          <:cell as |c|><span>{{#each c.data.names as |name i|}}{{if i ' or '}}<code
                >{{name}}</code>{{/each}}</span></:cell>
        </g.Column>
        <g.Column @id='sets' @label='What it sets' @size={{260}} @flex={{1}} />
      </LatticeGrid>
    </div>

    <h2>Neon</h2>
    <p>
      Use the pooled URL of the project: its host has
      <code>-pooler</code>. The pooler is in transaction mode, so the migrations cannot use it. Kiln
      removes
      <code>-pooler</code>
      from the host for the migrations. Neon accepts only connections with TLS.
    </p>

    <h2>Supabase</h2>
    <p>
      Use the URL of the pooler. Port 6543 is transaction mode. For the migrations, Kiln uses port
      5432 of the same host. Supabase signs its certificates with its own CA:
    </p>
    <ol>
      <li>Download the CA from the database settings of the project.</li>
      <li>Set <code>KILN_DATABASE_CA_FILE</code> to the path of the file.</li>
    </ol>
    <p>Supabase accepts only connections with TLS.</p>

    <h2>A Postgres server of your own</h2>
    <p>
      Set
      <code>KILN_DATABASE_URL</code>. When a pooler that Kiln does not know is in transaction mode,
      set
      <code>KILN_DATABASE_POOL_MODE=transaction</code>
      and
      <code>KILN_DATABASE_DIRECT_URL</code>.
    </p>

    <h2>When a setting is wrong</h2>
    <p>Kiln stops at the start, and tells you what to change. For example:</p>
    <ul>
      <li>"Set KILN_DATABASE_URL to the URL of the Postgres database."</li>
      <li>
        "Neon and Supabase accept only connections with TLS. Remove sslmode=disable and
        KILN_DATABASE_TLS=off."
      </li>
      <li>
        "A pooler in transaction mode cannot run the migrations. Set KILN_DATABASE_DIRECT_URL to a
        direct connection."
      </li>
    </ul>
  </article>
</template>
