import type { TOC } from '@ember/component/template-only'

/** The repos of a project (FR-23), each with a link to GitHub. */
const RepoLinks: TOC<{ Args: { repos: readonly string[] } }> = <template>
  <span class='kiln-project-repos'>
    {{#each @repos as |repo|}}
      <a
        href='https://github.com/{{repo}}'
        class='kiln-ink-link'
        target='_blank'
        rel='noopener noreferrer'
        data-test-kiln-project-repo
      >{{repo}}</a>
    {{/each}}
  </span>
</template>

export default RepoLinks
