// A fake GitHub API for the roles from the teams of a GitHub organization: the memberships of the
// org and of its teams, and the installation token of the Kiln GitHub App. The answers are the
// examples of @octokit/openapi 24.0.0 (in answers/github/), with the state and the role of each
// person. No test calls the network.
//
// The routes:
// - GET /orgs/{org}/memberships/{username}
//   https://docs.github.com/rest/orgs/members#get-organization-membership-for-a-user
// - GET /orgs/{org}/members?role=&per_page=&page=
//   https://docs.github.com/rest/orgs/members#list-organization-members
// - GET /orgs/{org}/teams/{team_slug}/memberships/{username}
//   https://docs.github.com/rest/teams/members#get-team-membership-for-a-user
// - GET /orgs/{org}/installation
//   https://docs.github.com/rest/apps/apps#get-an-organization-installation-for-the-authenticated-app
// - POST /app/installations/{installation_id}/access_tokens
//   https://docs.github.com/rest/apps/apps#create-an-installation-access-token-for-an-app
import { readFileSync } from 'node:fs'

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/github/${name}.json`, import.meta.url), 'utf8')) as {
    [key: string]: unknown
  }

export const GITHUB_API = 'https://api.github.com'
export const ORG = 'Ember-Workbench'
export const INSTALLATION_ID = 45_867_123
export const INSTALLATION_TOKEN = 'ghs_16C7e42F292c6912E7710c838347Ae178B4a'

export interface FakeOrg {
  /** The org owners (the org role `admin`). */
  owners?: string[]
  /** The team slug, and the logins with an active membership. */
  teams?: Record<string, string[]>
  /** The logins with an active membership and no team. */
  members?: string[]
  /** The logins with a pending invitation to the org. */
  pending?: string[]
  /** The status of each answer while it is set: GitHub fails. */
  failing?: number
}

const lower = (logins: readonly string[] = []) => logins.map(login => login.toLowerCase())

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The fake API. Change `org` in a test to add or remove a person. */
export function fakeGitHub(org: FakeOrg = {}) {
  const calls: { method: string; path: string; authorization: string | null; body?: unknown }[] = []
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = init.method ?? 'GET'
    const headers = new Headers(init.headers)
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined
    calls.push({
      method,
      path: url.pathname,
      authorization: headers.get('authorization'),
      ...(body === undefined ? {} : { body }),
    })
    if (url.origin !== GITHUB_API) throw new Error(`no answer for ${url.origin}`)
    if (org.failing) return json({ message: 'Server Error' }, org.failing)
    const parts = url.pathname.split('/').map(decodeURIComponent)
    const sameOrg = (name: string | undefined) => name?.toLowerCase() === ORG.toLowerCase()

    // /orgs/{org}/memberships/{username}
    if (
      method === 'GET' &&
      parts[1] === 'orgs' &&
      sameOrg(parts[2]) &&
      parts[3] === 'memberships'
    ) {
      const login = parts[4]!.toLowerCase()
      const inTeam = [org.members, ...Object.values(org.teams ?? {})].some(team =>
        lower(team).includes(login),
      )
      const owner = lower(org.owners).includes(login)
      const pending = lower(org.pending).includes(login)
      if (!owner && !inTeam && !pending) return json({ message: 'Not Found' }, 404)
      return json({
        ...answer('org-membership'),
        state: pending ? 'pending' : 'active',
        role: owner ? 'admin' : 'member',
      })
    }
    // /orgs/{org}/members
    if (method === 'GET' && parts[1] === 'orgs' && sameOrg(parts[2]) && parts[3] === 'members') {
      const owners = org.owners ?? []
      const all = [...(org.members ?? []), ...Object.values(org.teams ?? {}).flat()]
      const members = [...new Set(all)].filter(
        login => !lower(owners).includes(login.toLowerCase()),
      )
      const size = Number(url.searchParams.get('per_page') ?? 30)
      const start = (Number(url.searchParams.get('page') ?? 1) - 1) * size
      const [example] = answer('org-members') as unknown as object[]
      const logins = url.searchParams.get('role') === 'admin' ? owners : members
      return json(logins.slice(start, start + size).map(login => ({ ...example, login })))
    }
    // /orgs/{org}/teams/{team_slug}/memberships/{username}
    if (method === 'GET' && parts[1] === 'orgs' && sameOrg(parts[2]) && parts[3] === 'teams') {
      const members = org.teams?.[parts[4]!]
      if (!members || !lower(members).includes(parts[6]!.toLowerCase()))
        return json({ message: 'Not Found' }, 404)
      return json({ ...answer('team-membership'), role: 'member', state: 'active' })
    }
    // /orgs/{org}/installation
    if (method === 'GET' && parts[1] === 'orgs' && sameOrg(parts[2]) && parts[3] === 'installation')
      return json({ ...answer('installation'), id: INSTALLATION_ID })
    // /app/installations/{installation_id}/access_tokens
    if (method === 'POST' && url.pathname === `/app/installations/${INSTALLATION_ID}/access_tokens`)
      return json({ ...answer('installation-token'), token: INSTALLATION_TOKEN }, 201)
    return json({ message: 'Not Found' }, 404)
  }) as typeof globalThis.fetch
  return { org, calls, fetch }
}
