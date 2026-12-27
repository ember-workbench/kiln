import { codeSample } from 'docs-app/code-sample'
import GuideStatus from 'docs-app/components/guide-status'

/** One delivery of a webhook: two headers, then the body. */
const DELIVERY = `x-kiln-event: issue.state
x-kiln-signature: sha256=<HMAC-SHA256 of the body with the secret, as hex>

{
  "type": "issue.state",
  "team": "KLN",
  "issue": "<ID>",
  "key": "KLN-12",
  "event": "<ID>",
  "from": "started",
  "to": "review",
  "at": 1765130400000,
  "actor": { "kind": "person", "id": "octocat" }
}`

/** Private teams, roles and the webhooks out (FR-29, WI-26). */
<template>
  <article class='guide-prose'>
    <h1>Teams, roles and webhooks</h1>
    <GuideStatus @state='In progress'>
      The members, the roles and the webhooks out are built on the server, with no screen. The
      server is not deployed.
    </GuideStatus>

    <h2>Each team is private</h2>
    <p>
      Only a member of a team opens its room, its issues, its cycles and its search results. A
      person who is not a member gets nothing of the team. Kiln has no public team, because the
      GitHub sign-in alone does not make a person part of your workspace.
    </p>

    <h2>Roles</h2>
    <ul>
      <li><strong>Admin</strong>: writes the issues, and changes the types, fields, templates and
        rules.</li>
      <li><strong>Member</strong>: writes the issues.</li>
      <li><strong>Guest</strong>: reads the issues only. A guest can mark its own inbox read and
        follow an issue.</li>
    </ul>
    <p>
      The teams of the GitHub org give the roles. The server reads them from GitHub, and it keeps no
      role of its own. The org is
      <code>KILN_GITHUB_ORG</code>
      (<code>Ember-Workbench</code>).
    </p>
    <ul>
      <li>
        <code>kiln-admins</code>: an owner of Kiln, and an admin of each team. An owner has each
        access: Operate, the export, the agent tokens and the Benchdog dashboard.
      </li>
      <li><code>kiln-members</code>: a member of each team.</li>
      <li>An owner of the GitHub org: an owner of Kiln, and an admin of each team.</li>
      <li>A person in no Kiln team: no role. The person gets nothing of a team.</li>
    </ul>
    <p>
      A role applies in each team. No GitHub team gives the role Guest now. The server checks each
      role as a role of Benchdog Authz:
    </p>
    <ul>
      <li><code>team-admin</code>: reads the members and changes the webhooks of the team, and edits
        the issues of a Linear team.</li>
      <li><code>team-member</code>: reads the members and the cycles of the team, and edits the
        issues of a Linear team.</li>
      <li><code>team-guest</code>: reads the members and the cycles of the team only.</li>
      <li><code>owner</code>: each access in each team.</li>
    </ul>

    <h2>Give or remove access</h2>
    <ol>
      <li>
        To give access, add the person to the team
        <code>kiln-members</code>
        or
        <code>kiln-admins</code>
        of the GitHub org. The person must accept the invitation of the org: a pending invitation
        gives no role.
      </li>
      <li>
        To remove access, remove the person from the team. The role ends within 5 minutes. A
        connection to a room that is open stays until it closes.
      </li>
    </ol>
    <p>
      The server and the Benchdog dashboard do not change the roles. These requests answer 410 with
      the name of the org:
      <code>POST /teams/&lt;KEY&gt;/members</code>
      and
      <code>POST /teams/&lt;KEY&gt;/members/&lt;login&gt;/remove</code>. The Access page of the
      dashboard shows the roles, and refuses each change.
    </p>
    <p>
      <code>GET /teams/&lt;KEY&gt;/members</code>
      gives the people that opened the room of the team, with their role now. When a person joins
      the room, the server writes the role into the team document too. So the app and the server
      refuse the same changes.
    </p>
    <p>
      When GitHub does not answer, the server refuses access: the requests answer 503, and nobody
      joins a room.
    </p>

    <h2>Webhooks out</h2>
    <p>
      A webhook sends each change of state of the team to your URL. Set
      <code>KILN_WEBHOOK_KEY</code>
      on the server first: 32 random bytes in base64. Then an owner or an admin of the team does
      these steps:
    </p>
    <ol>
      <li>
        Send
        <code>POST /teams/&lt;KEY&gt;/webhooks</code>
        with the body
        <code>{ "url": "https://example.com/kiln" }</code>. The URL must be https on a public host.
        The server refuses
        <code>localhost</code>, a private address and a host name with no dot.
      </li>
      <li>
        Keep the
        <code>secret</code>
        of the answer. The server shows it one time.
      </li>
    </ol>
    <p>Each delivery is a POST with JSON:</p>
    <pre tabindex='0'>{{codeSample 'http' DELIVERY}}</pre>
    <ul>
      <li>Check the signature before you read the body.</li>
      <li>
        A change can come two times. Use
        <code>event</code>
        to find a second delivery of the same change.
      </li>
      <li>The server does not follow a redirect.</li>
      <li>A webhook gets the changes from the time you added it.</li>
      <li>An answer that is not 2xx sends the change again after the next change of the team.</li>
      <li>
        <code>GET /teams/&lt;KEY&gt;/webhooks</code>
        lists the webhooks, and
        <code>POST /teams/&lt;KEY&gt;/webhooks/&lt;id&gt;/remove</code>
        removes one.
      </li>
    </ul>
  </article>
</template>
