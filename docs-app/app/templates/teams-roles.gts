import GuideStatus from 'docs-app/components/guide-status'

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
      <li><strong>Member</strong>: writes the issues. A person with no role is a member.</li>
      <li><strong>Guest</strong>: reads the issues only. A guest can mark its own inbox read and
        follow an issue.</li>
    </ul>
    <p>
      Each role is a grant of Benchdog Authz, in the database of the server. The tenant of the grant
      is the team key: a role in one team gives nothing in another team.
    </p>
    <ul>
      <li><code>team-admin</code>: reads and changes the members and the webhooks of the team, and
        edits the issues of a Linear team.</li>
      <li><code>team-member</code>: reads the members and the cycles of the team, and edits the
        issues of a Linear team.</li>
      <li><code>team-guest</code>: reads the members and the cycles of the team only.</li>
      <li>
        <code>owner</code>: each access in each team, Operate, the export, the agent tokens and the
        Benchdog dashboard. The server gives this role to each login of
        <code>KILN_OWNERS</code>
        at the start.
      </li>
    </ul>
    <p>
      An owner can also change the grants in the Access page of the Benchdog dashboard, at
      <code>/benchdog/</code>.
    </p>
    <p>
      An owner of the server or an admin of the team adds a member. Send these requests with a
      session of the Kiln server:
    </p>
    <ul>
      <li>
        <code>POST /teams/&lt;KEY&gt;/members</code>
        with the body
        <code>{ "login": "octocat", "role": "guest" }</code>
        adds a member or changes the role.
      </li>
      <li><code>GET /teams/&lt;KEY&gt;/members</code> gives the members and their roles.</li>
      <li><code>POST /teams/&lt;KEY&gt;/members/&lt;login&gt;/remove</code> removes a member.</li>
    </ul>
    <p>
      The server writes the grant of the role, and the role into the team document too. So the app
      and the server refuse the same changes. A removed member cannot join the room again. A
      connection that is open stays until it closes.
    </p>
    <p>
      An owner of the server is not an admin of a team in the app. To change the types, fields,
      templates and rules, an owner first gives its own login the role
      <code>admin</code>.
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
    <pre><code>x-kiln-event: issue.state x-kiln-signature: sha256=&lt;HMAC-SHA256 of the body with
        the secret, as hex&gt; { "type": "issue.state", "team": "KLN", "issue": "&lt;ID&gt;", "key":
        "KLN-12", "event": "&lt;ID&gt;", "from": "started", "to": "review", "at": 1765130400000,
        "actor": { "kind": "person", "id": "octocat" } }</code></pre>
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
