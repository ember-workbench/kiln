import GuideStatus from 'docs-app/components/guide-status'

/** Linear-backed teams and imports (FR-27, WI-24). */
<template>
  <article class='guide-prose'>
    <h1>Linear and imports</h1>
    <GuideStatus @state='In progress'>
      The server links a team to Linear, sends the edits to Linear, reads its webhook and imports
      Linear, Jira and GitHub Issues. The edits are behind the flag tracker.linear. The import has
      no screen, and the server is not deployed.
    </GuideStatus>
    <p>
      A team of Kiln has one source of issues: Kiln or Linear. Two sources for one issue lose edits,
      so Kiln does not sync in two directions.
    </p>

    <h2>A Linear-backed team</h2>
    <p>
      Linear is the only source of the issues of a Linear-backed team. The server keeps a copy of
      the team in Kiln, and only the server writes it. The keys of the issues are the keys of
      Linear, for example
      <code>ENG-12</code>. The workflow of the team is the workflow of Linear.
    </p>
    <ul>
      <li>
        An edit of the title, the state or the priority goes to Linear first. When Linear has it,
        the server writes it into the team. Kiln refuses an edit of another field, except the
        estimate.
      </li>
      <li>
        Linear keeps its estimate in points, and Kiln estimates in days. So the estimate stays in
        Kiln: Kiln does not send it to Linear, and does not read the estimate of Linear.
      </li>
      <li>
        This team needs the network. With no network, Kiln refuses the edit and says so. The edit
        does not wait in the local copy.
      </li>
      <li>
        The webhook of Linear tells the server about each change in Linear. The server reads the
        issue again from Linear, then writes it into the team.
      </li>
      <li>Kiln does not copy the description and the comments of a Linear issue.</li>
    </ul>

    <h2>Link a team to Linear</h2>
    <p>
      An edit in Linear cannot be undone. Test the link on a scratch Linear workspace first. The
      owner of the Kiln server does these steps one time:
    </p>
    <ol>
      <li>
        Set
        <code>KILN_LINEAR_TOKEN_KEY</code>
        on the server: 32 random bytes in base64, for example the output of
        <code>openssl rand -base64 32</code>. The server seals each Linear API key with it.
      </li>
      <li>
        In Linear, make a webhook for issues to
        <code>https://&lt;your server&gt;/hooks/linear</code>. Set its signing secret in
        <code>KILN_LINEAR_WEBHOOK_SECRET</code>. With no secret, the server refuses each event.
      </li>
      <li>
        Send
        <code>POST /teams/&lt;KEY&gt;/linear</code>
        with the session of an owner and the body
        <code>{ "linearTeam": "&lt;the ID of the Linear team&gt;", "token": "&lt;a Linear API
          key&gt;" }</code>. Use a new key of Kiln: the server refuses a team that has issues of
        Kiln.
      </li>
      <li>Turn on the flag tracker.linear for the members of the team.</li>
    </ol>

    <h2>Import from Linear, Jira or GitHub Issues</h2>
    <p>
      An import copies the issues of another tracker into a team of Kiln one time. Each issue gets a
      key of Kiln, and its old key stays an alias. So a search for
      <code>PROJ-7</code>
      or
      <code>joegaudet/kiln#12</code>
      opens the imported issue. A second import of the same issues changes them and makes no copy.
    </p>
    <ol>
      <li>
        Export the pages of the other tracker. For Jira, use
        <code>GET /rest/api/3/search/jql</code>
        with the fields
        <code>summary,status,priority,assignee,created</code>. For GitHub Issues, use
        <code>GET /repos/&lt;owner&gt;/&lt;repo&gt;/issues?state=all</code>. For Linear, use the
        query
        <code>KilnLinearIssues</code>
        of
        <code>server/src/linear.ts</code>.
      </li>
      <li>
        Send
        <code>POST /teams/&lt;KEY&gt;/import</code>
        with the session of an owner and the body
        <code>{ "source": "jira", "pages": [ ... ] }</code>. The source is
        <code>linear</code>,
        <code>jira</code>
        or
        <code>github</code>.
      </li>
      <li>
        Read the answer. It names the new, the changed and the same issues, and each old key that
        another issue has already.
      </li>
    </ol>
    <p>The server keeps no token of an import. A Linear-backed team takes no import.</p>
  </article>
</template>
