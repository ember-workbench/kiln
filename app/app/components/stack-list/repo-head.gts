import type { TOC } from '@ember/component/template-only'
import InsightsLink from './insights-link.gts'
import type { RepoBlock } from './repo-blocks.ts'

const pullRequests = (count: number) => `${count} pull ${count === 1 ? 'request' : 'requests'}`

/**
 * The header of a repo in the Cards and the Graph views: the name of the repo in the mono font of
 * the sidebar, the count of its pull requests, and its Coder insights link (FR-23, FR-25). Each
 * repo has one header, as the sidebar tree has.
 */
const RepoHead: TOC<{ Args: { repoBlock: RepoBlock } }> = <template>
  <header class='kiln-repo-head' data-test-kiln-repo-head>
    <h2 class='kiln-repo-name'><code class='kiln-repo'>{{@repoBlock.repo}}</code></h2>
    <span class='kiln-muted'>{{pullRequests @repoBlock.count}}</span>
    <InsightsLink @repo={{@repoBlock.repo}} />
  </header>
</template>

export default RepoHead
