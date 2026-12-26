import { LinkTo } from '@ember/routing'

/** One pull request in Kiln: the tabs, the stack in the sidebar and the plan panel. */
<template>
  <article class='guide-prose'>
    <h1>The pull request page</h1>
    <p>
      Click the title of a pull request in
      <LinkTo @route='stack-list'>the stack list</LinkTo>. Kiln opens the pull request in place.
      Click
      <strong>Back</strong>
      to go back to the list.
    </p>
    <p>
      The head of the page shows the repo, the title, the number and the state. It also shows the
      author, the number of commits, the base branch and the head branch.
    </p>

    <h2>The tabs</h2>
    <p>Each tab shows a count, as on GitHub.</p>
    <ul>
      <li><strong>Conversation</strong>: the description and the timeline of the pull request.</li>
      <li><strong>Commits</strong>: the commits of the pull request.</li>
      <li><strong>Checks</strong>: the checks of the head commit, in groups.</li>
      <li><strong>Files changed</strong>: the changed files and their diff.</li>
      <li><strong>Polish</strong>: the polish rounds of the pull request, newest first, with the
        findings of each round. A pull request in a Coder insights group shows a hint.</li>
    </ul>
    <p>
      The URL has the tab, for example
      <code>#/pr/joegaudet/kiln/12/files</code>. Share it to open the same tab.
    </p>

    <h2>The polish report of a round</h2>
    <p>
      The skillsaw
      <code>polish-once</code>
      skill can commit the report of each round to the quality folder of the knowledge base. In the
      Polish tab, click
      <strong>Open the report</strong>
      to see that page in Kiln, for example
      <code>#/pr/joegaudet/harnessed/144/polish/3</code>. Use the round switch to see the report of
      another round. Click
      <strong>Copy the team link</strong>
      to copy the address of the report in the knowledge base.
    </p>
    <p>
      The report page comes from the branch of the pull request, so Kiln does not trust it. Kiln
      shows it in a sandboxed frame: the page cannot run a script, and it gets no token. A report
      that is a claude.ai link opens in the browser.
    </p>

    <h2>The stack in the sidebar</h2>
    <p>
      The sidebar has a line for each of your stacks. The stack of the pull request also shows its
      pull requests, top first. Click a pull request to open it.
    </p>

    <h2>On a phone</h2>
    <p>
      On a screen less than 600 px wide, the pull request shows first. The row at the top has the
      way back to the stack, the place in the stack, and
      <strong>Menu</strong>. Click
      <strong>Menu</strong>
      to open the sidebar. The bar at the bottom has
      <strong>Open on GitHub</strong>
      and
      <strong>Refresh</strong>.
    </p>

    <h2>The plan panel</h2>
    <p>
      The plan panel shows the links of the pull request to its issue and to its plan, as the links
      of the stack list do.
    </p>

    <h2>When Kiln cannot read the pull request</h2>
    <p>
      Kiln shows why. It can offer another account (<strong>Use</strong>
      and the login) or
      <strong>Install Kiln on this repo</strong>. Else, click
      <strong>Try again</strong>.
    </p>
  </article>
</template>
