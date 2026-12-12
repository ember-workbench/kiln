import GuideStatus from 'docs-app/components/guide-status'

/** Agents take ready work (FR-28, WI-25). */
<template>
  <article class='guide-prose'>
    <h1>Agents take ready work</h1>
    <GuideStatus @state='In progress'>
      The agent tokens, the MCP tools and the checks of an agent are built on the server. The server
      is not deployed. The MCP tools of the desktop app and "Work this issue" in the Claude panel
      are not built.
    </GuideStatus>
    <p>
      An agent, for example Foreman or a Claude Code session, takes a ready issue of a team and
      works on it. The server writes each change of the agent into the team, with the agent as the
      actor. So the history shows what the agent did.
    </p>

    <h2>What an agent can do</h2>
    <p>
      A ready issue is in Todo, has its three estimates, has no open blocker, and nobody has it. An
      agent can do these things, and nothing more:
    </p>
    <ul>
      <li>read the ready issues of its team, in the order of rank,</li>
      <li>read one issue by its key or an old key,</li>
      <li>take a ready issue: the agent becomes the assignee, and the issue moves to In progress,</li>
      <li>move its issue to In progress or In review,</li>
      <li>add a comment to an issue.</li>
    </ul>
    <p>
      An agent cannot move an issue to Done, In release or Live. It cannot merge or approve a pull
      request. It cannot change a title, an estimate, a relation or a view. The server refuses each
      of these changes.
    </p>

    <h2>Make a token for an agent</h2>
    <p>
      A token is for one agent of one team. The server keeps only the SHA-256 of the token, so it
      shows the token one time. An owner of the Kiln server does these steps:
    </p>
    <ol>
      <li>
        Send
        <code>POST /teams/&lt;KEY&gt;/agents</code>
        with the session of an owner and the body
        <code>{ "name": "claude" }</code>. The name has 1 to 32 lower case letters, digits and -.
      </li>
      <li>
        Keep the
        <code>token</code>
        of the answer in a secret store. The agent is
        <code>agent:claude</code>.
      </li>
      <li>
        To stop a token, send
        <code>POST /teams/&lt;KEY&gt;/agents/claude/revoke</code>. A new token for the same name
        also stops the old token.
      </li>
    </ol>

    <h2>Connect an agent</h2>
    <p>
      The server gives the MCP tools at
      <code>https://&lt;your server&gt;/mcp</code>, on Streamable HTTP. Send the token in the header
      <code>Authorization: Bearer &lt;token&gt;</code>. The tools are
      <code>kiln_ready_issues</code>,
      <code>kiln_issue</code>,
      <code>kiln_take_issue</code>
      and
      <code>kiln_comment_issue</code>.
    </p>
    <ul>
      <li>
        Foreman: add the server as an MCP server of the agent, with the URL and the header
        <code>authorization</code>
        in
        <code>headers</code>.
      </li>
      <li>
        Claude Code: run
        <code>claude mcp add --transport http kiln https://&lt;your server&gt;/mcp --header
          "Authorization: Bearer &lt;token&gt;"</code>.
      </li>
    </ul>

    <h2>An agent in the room of its team</h2>
    <p>
      An agent can also join the room
      <code>team:&lt;KEY&gt;</code>
      of its team with its token, as a person joins with a session. It cannot join another room. The
      server checks each update of the agent, and refuses an update that an agent must not make. No
      other member gets a refused update.
    </p>
  </article>
</template>
