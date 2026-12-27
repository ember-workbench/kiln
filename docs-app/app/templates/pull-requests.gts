import GuideStatus from 'docs-app/components/guide-status'

/** Pull requests move issues (FR-15, WI-15). */
<template>
  <article class='guide-prose'>
    <h1>Pull requests move issues</h1>
    <GuideStatus @state='In progress'>
      The server moves issues on the pull request events of GitHub. The server is not deployed, and
      the Kiln GitHub App has no webhook yet.
    </GuideStatus>
    <p>
      Kiln moves an issue when its pull request opens and when it merges. You do not move the issue
      by hand. The history of the issue names GitHub and the pull request.
    </p>

    <h2>Name the issue in the pull request</h2>
    <p>
      Put the key of the issue in the branch name, for example
      <code>kln-14-stick-edits</code>. The case does not matter. Kiln reads the branch first, then
      the title, then the description after a word such as
      <code>Closes</code>
      or
      <code>Refs</code>. Only a key of a team of the Kiln server counts. After a team gets a new
      prefix, the old key also counts.
    </p>

    <h2>The moves</h2>
    <ul>
      <li>
        A pull request opens, opens again or is ready for review: the issue moves to In review. A
        draft pull request also moves it.
      </li>
      <li>
        A pull request merges into the default branch of its repo: the issue moves to Done, at the
        time of the merge.
      </li>
      <li>
        <strong>Collapse stack</strong>
        merges each pull request of the stack into the default branch, bottom first. So each issue
        of the stack moves to Done.
      </li>
    </ul>
    <p>
      A move only goes forward. Kiln does not move an issue back from Done, In release or Live. A
      pull request that closes with no merge does not move the issue. A merge into another branch of
      the stack does not move it either, because the work is not on the trunk yet.
    </p>
    <p>
      The author of the pull request must have a role in the repo or in the GitHub org, at open and
      at the merge. An owner, a member and a collaborator can also use a branch of a fork. A pull
      request of an app of the org has its branch in the repo, so it moves the issue too. A pull
      request of a person with no role moves no issue. A maintainer moves the issue by hand.
    </p>
    <p>
      The description of a pull request of Dependabot or Renovate quotes release notes. So Kiln
      reads only its branch and its title.
    </p>
    <p>
      An issue in Triage leaves Triage only with a full estimate. With no estimate, the issue stays,
      and the server logs the refusal.
    </p>

    <h2>Connect the GitHub App</h2>
    <p>The owner of the Kiln server does these steps one time:</p>
    <ol>
      <li>
        Set
        <code>KILN_GITHUB_WEBHOOK_SECRET</code>
        on the server. With no secret, the server refuses each event.
      </li>
      <li>
        In the settings of the Kiln GitHub App, set the webhook URL to
        <code>https://&lt;your server&gt;/hooks/github</code>, with the same secret.
      </li>
      <li>Give the app the permission Pull requests (read), and subscribe it to Pull request.</li>
      <li>
        Install the app on the GitHub org of
        <code>KILN_GITHUB_ORG</code>. Only the pull requests in the repos of this org move issues.
      </li>
      <li>
        Set
        <code>KILN_APP_ID</code>
        and
        <code>KILN_PRIVATE_KEY</code>
        on the server, and give the app the organization permission Members (read). The server looks
        up an author in the org with them. When GitHub does not answer, the server answers 503.
        Deliver the event again in the settings of the app.
      </li>
    </ol>
  </article>
</template>
