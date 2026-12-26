// The readers of an import (Kiln Tracker FR-27, WI-24): the pages that an owner exports from
// Linear, Jira or GitHub Issues, in the words of Kiln. The server never keeps a token of an
// import: the owner sends the pages.
//
// - Linear: the answers of the query `ISSUES` of `linear.ts`.
// - Jira: the pages of GET /rest/api/3/search/jql with the fields summary, status, priority,
//   assignee and created:
//   https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/#api-rest-api-3-search-jql-get
//   A status category is `new`, `indeterminate` or `done`:
//   https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-status-categories/
// - GitHub Issues: the pages of GET /repos/{owner}/{repo}/issues?state=all. An item with
//   `pull_request` is a pull request, not an issue:
//   https://docs.github.com/rest/issues/issues#list-repository-issues
import { defineValue, list, num, one, orMissing, orNull, readValue, text } from '@kiln/github'
import { StateCategory } from '@kiln/tracker'
import { Priority, type ExternalIssue, type ImportSource } from '@kiln/tracker-docs'
import { IssuesAnswerValue, issueOf } from './linear.ts'

/* Jira -------------------------------------------------------------------------------------- */

interface JiraIssueWire {
  key: string
  fields: {
    summary: string
    status: { statusCategory: { key: string } }
    priority: { name: string } | null
    assignee: { displayName: string } | null
    created: string
  }
}
const named = <K extends string>(type: string, key: K) =>
  defineValue<Record<K, string>>(type, { [key]: text() } as never)
const JiraFieldsValue = defineValue<JiraIssueWire['fields']>('jira-fields', {
  summary: text(),
  status: one(
    defineValue<{ statusCategory: { key: string } }>('jira-status', {
      statusCategory: one(named('jira-status-category', 'key')),
    }),
  ),
  priority: orNull(one(named('jira-priority', 'name'))),
  assignee: orNull(one(named('jira-user', 'displayName'))),
  created: text(),
})
const JiraPageValue = defineValue<{ issues: JiraIssueWire[] }>('jira-page', {
  issues: list(
    one(defineValue<JiraIssueWire>('jira-issue', { key: text(), fields: one(JiraFieldsValue) })),
  ),
})

const JIRA_CATEGORY = new Map<string, StateCategory>([
  ['new', StateCategory.Todo],
  ['indeterminate', StateCategory.Started],
  ['done', StateCategory.Done],
])
/** The default priorities of Jira. Another name has no priority in Kiln. */
const JIRA_PRIORITY = new Map<string, Priority>([
  ['Highest', Priority.Urgent],
  ['High', Priority.High],
  ['Medium', Priority.Medium],
  ['Low', Priority.Low],
  ['Lowest', Priority.Low],
])

const jiraIssue = (issue: JiraIssueWire): ExternalIssue => ({
  id: '',
  key: issue.key,
  title: issue.fields.summary,
  category: JIRA_CATEGORY.get(issue.fields.status.statusCategory.key) ?? StateCategory.Backlog,
  state: null,
  priority: JIRA_PRIORITY.get(issue.fields.priority?.name ?? '') ?? Priority.None,
  assignee: issue.fields.assignee?.displayName ?? null,
  createdAt: Date.parse(issue.fields.created),
})

/* GitHub Issues ----------------------------------------------------------------------------- */

interface GitHubIssueWire {
  number: number
  title: string
  state: string
  state_reason: string | null
  repository_url: string
  created_at: string
  assignee: { login: string } | null
  pull_request: { url: string } | undefined
}
const GitHubIssueValue = defineValue<GitHubIssueWire>('github-issue', {
  number: num(),
  title: text(),
  state: text(),
  state_reason: orNull(text()),
  repository_url: text(),
  created_at: text(),
  assignee: orNull(one(named('github-issue-user', 'login'))),
  pull_request: orMissing(one(named('github-issue-pull', 'url'))),
})
const GitHubPageValue = defineValue<{ items: GitHubIssueWire[] }>('github-issue-page', {
  items: list(one(GitHubIssueValue)),
})

const githubIssue = (issue: GitHubIssueWire): ExternalIssue => {
  const repo = new URL(issue.repository_url).pathname.replace(/^\/repos\//, '')
  const closed = issue.state === 'closed'
  return {
    id: '',
    key: `${repo}#${issue.number}`,
    title: issue.title,
    category: !closed
      ? StateCategory.Backlog
      : issue.state_reason === 'not_planned' || issue.state_reason === 'duplicate'
        ? StateCategory.Canceled
        : StateCategory.Done,
    state: null,
    priority: Priority.None,
    // A GitHub login is the name of a person in Kiln.
    assignee: issue.assignee?.login ?? null,
    createdAt: Date.parse(issue.created_at),
  }
}

/**
 * The issues of the pages of an import. Throws `UnreadableAnswer` when a page is not an answer
 * of the source. The import writes no issue of a page that Kiln cannot read.
 */
export function importedIssues(source: ImportSource, pages: readonly unknown[]): ExternalIssue[] {
  return pages.flatMap(page => {
    switch (source) {
      case 'linear': {
        const data = (page as { data?: unknown })?.data ?? page
        return readValue(IssuesAnswerValue, data).value.team.issues.nodes.map(issueOf)
      }
      case 'jira':
        return readValue(JiraPageValue, page).value.issues.map(jiraIssue)
      case 'github':
        return readValue(GitHubPageValue, { items: page })
          .value.items.filter(item => item.pull_request === undefined)
          .map(githubIssue)
    }
  })
}
