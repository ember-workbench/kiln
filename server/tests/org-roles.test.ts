// The roles of Kiln and of the Benchdog dashboard come from the teams of the GitHub org (ADR 0014,
// "Kiln takes roles from GitHub org teams"). `orgRoles` gives the grants of a login for Benchdog
// Authz from `githubOrgRoles` of @benchdog-ts/authz. The fake GitHub API is in github-org.ts.
import { describe, expect, it } from 'vitest'
import { GitHubOrgError, MemoryGrantStore } from '@benchdog-ts/authz'
import { benchdogRoles, orgRoles, rolesSource } from '../src/org-roles.ts'
import { Role, rolesIn, SERVICE_ID } from '../src/policy.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG, type FakeOrg } from './github-org.ts'

const FIVE_MINUTES = 5 * 60_000
const FOUR_MINUTES = 4 * 60_000

function rolesOf(org: FakeOrg = {}) {
  const github = fakeGitHub(org)
  let now = 0
  let tokens = 0
  const roles = orgRoles({
    org: ORG,
    kilnPrefix: 'kiln-',
    benchdogPrefix: 'benchdog-',
    apiUrl: GITHUB_API,
    token: async () => (tokens++, INSTALLATION_TOKEN),
    fetch: github.fetch,
    now: () => now,
  })
  const roleNames = async (login: string) =>
    (await roles.grantsFor(login)).map(grant => [grant.role, grant.tenant ?? '*'])
  return {
    github,
    roles,
    roleNames,
    tokens: () => tokens,
    later: (ms: number) => void (now += ms),
  }
}

const TEAMS = {
  'kiln-admins': ['ana'],
  'kiln-members': ['bo', 'cy'],
  'benchdog-admins': ['dee'],
  'benchdog-approvers': ['eve'],
  'benchdog-editors': ['fay', 'cy'],
  'benchdog-viewers': ['gus', 'fay'],
}

describe('the roles from the teams of the GitHub org', () => {
  it('gives an org owner the Kiln role owner and the dashboard role admin', async () => {
    const { roleNames } = rolesOf({ owners: ['joe'] })
    expect(await roleNames('joe')).toEqual([
      [Role.Owner, '*'],
      [Role.TeamAdmin, '*'],
      [Role.Admin, '*'],
    ])
  })

  it('gives kiln-admins the role owner, and admin of each team', async () => {
    const { roleNames } = rolesOf({ teams: TEAMS })
    expect(await roleNames('ana')).toEqual([
      [Role.Owner, '*'],
      [Role.TeamAdmin, '*'],
    ])
  })

  it('gives kiln-members the effective role team-member in each team', async () => {
    const { roles, roleNames } = rolesOf({ teams: TEAMS })
    expect(await roleNames('bo')).toEqual([[Role.TeamMember, '*']])
    for (const team of ['KLN', 'OPS', 'ENG'])
      expect([team, await rolesIn(roles, team, 'bo')]).toEqual([team, [Role.TeamMember]])
  })

  it('gives no role to a login in no team, to a pending invitation and to a bad login', async () => {
    const { roleNames, github } = rolesOf({ teams: TEAMS, pending: ['pat'] })
    expect(await roleNames('mallory')).toEqual([])
    expect(await roleNames('pat')).toEqual([])
    expect(await roleNames('not a login')).toEqual([])
    expect(github.calls.some(call => call.path.includes('not a login'))).toBe(false)
  })

  it('gives each benchdog team its dashboard role', async () => {
    const { roleNames } = rolesOf({ teams: TEAMS })
    expect(await roleNames('dee')).toEqual([[Role.Admin, '*']])
    expect(await roleNames('eve')).toEqual([[Role.Approver, '*']])
    expect(await roleNames('gus')).toEqual([[Role.Viewer, '*']])
  })

  it('gives the higher role to a login in two teams, and the roles of Kiln and of the dashboard', async () => {
    const { roleNames } = rolesOf({
      teams: { ...TEAMS, 'kiln-admins': ['ana', 'cy'] },
    })
    expect(await roleNames('fay')).toEqual([[Role.Editor, '*']])
    expect(await roleNames('cy')).toEqual([
      [Role.Owner, '*'],
      [Role.TeamAdmin, '*'],
      [Role.Editor, '*'],
    ])
  })

  it('compares the logins with no case, and gives the grants to the login as asked', async () => {
    const { roles } = rolesOf({ teams: TEAMS })
    expect(await roles.grantsFor('Bo')).toEqual([{ subject: 'Bo', role: Role.TeamMember }])
  })

  it('asks GitHub with the installation token, and the org and team routes only', async () => {
    const { roles, github } = rolesOf({ teams: TEAMS })
    await roles.grantsFor('bo')
    expect(new Set(github.calls.map(call => call.authorization))).toEqual(
      new Set([`Bearer ${INSTALLATION_TOKEN}`]),
    )
    for (const call of github.calls) {
      expect(call.method).toBe('GET')
      expect(call.path).toMatch(
        /^\/orgs\/Ember-Workbench\/(memberships\/bo|teams\/(kiln|benchdog)-[a-z]+\/memberships\/bo)$/,
      )
    }
  })

  it('throws GitHubOrgError when GitHub fails, and keeps no role of before the error', async () => {
    const { roles, github, later } = rolesOf({ teams: TEAMS })
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([Role.TeamMember])
    github.org.failing = 502
    later(FIVE_MINUTES)
    await expect(roles.grantsFor('bo')).rejects.toBeInstanceOf(GitHubOrgError)
    await expect(rolesIn(roles, 'KLN', 'bo')).rejects.toBeInstanceOf(GitHubOrgError)
    github.org.failing = undefined
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([Role.TeamMember])
  })

  it('throws GitHubOrgError when the token fails', async () => {
    const github = fakeGitHub({ teams: TEAMS })
    const roles = orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      token: () => Promise.reject(new Error('The server has no KILN_APP_ID')),
      fetch: github.fetch,
    })
    await expect(roles.grantsFor('bo')).rejects.toBeInstanceOf(GitHubOrgError)
    expect(github.calls).toEqual([])
  })

  it('ends the access of a removed person after the cache period of 5 minutes', async () => {
    const { roles, github, later } = rolesOf({ teams: { 'kiln-members': ['bo'] } })
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([Role.TeamMember])
    github.org.teams = { 'kiln-members': [] }
    later(FIVE_MINUTES - 1)
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([Role.TeamMember])
    later(1)
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([])
  })

  it('ends the access at once after invalidate', async () => {
    const { roles, github } = rolesOf({ teams: { 'kiln-members': ['bo'] } })
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([Role.TeamMember])
    github.org.teams = { 'kiln-members': [] }
    roles.invalidate('BO')
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual([])
  })

  it('gives the service principal no grant, and asks GitHub nothing for it', async () => {
    const { roles, github, tokens } = rolesOf({ owners: [SERVICE_ID] })
    expect(await roles.grantsFor(SERVICE_ID)).toEqual([])
    expect([github.calls, tokens()]).toEqual([[], 0])
  })

  it('is a grant source of Benchdog Authz with the same grants as a store with those grants', async () => {
    const { roles } = rolesOf({ teams: TEAMS })
    const store = new MemoryGrantStore()
    await store.grant({ subject: 'bo', role: Role.TeamMember })
    expect(await rolesIn(roles, 'KLN', 'bo')).toEqual(await rolesIn(store, 'KLN', 'bo'))
  })
})

describe('the members of the GitHub org', () => {
  it('gives true for an owner, for a member of a team and for a member with no team', async () => {
    const { roles, github } = rolesOf({ owners: ['joe'], teams: TEAMS, members: ['Lee'] })
    for (const login of ['joe', 'bo', 'lee']) expect(await roles.isMember(login)).toBe(true)
    expect(github.calls).toEqual(
      ['joe', 'bo', 'lee'].map(login => ({
        method: 'GET',
        path: `/orgs/${ORG}/memberships/${login}`,
        authorization: `Bearer ${INSTALLATION_TOKEN}`,
      })),
    )
  })

  it('sees a new member at once: a pull request asks one time only', async () => {
    const { roles, github } = rolesOf()
    expect([await roles.membership('lee'), await roles.isMember('lee')]).toEqual([null, false])
    github.org.members = ['lee']
    expect(await roles.isMember('lee')).toBe(true)
  })

  it('gives false for a pending invitation, for another login and for a bot', async () => {
    const { roles } = rolesOf({ teams: TEAMS, pending: ['pat'] })
    for (const login of ['pat', 'octocat', 'dependabot[bot]'])
      expect(await roles.isMember(login)).toBe(false)
  })

  it('throws a GitHubOrgError with the status when GitHub fails, and with no token', async () => {
    const { roles } = rolesOf({ owners: ['joe'], failing: 502 })
    await expect(roles.isMember('joe')).rejects.toThrow(GitHubOrgError)
    await expect(roles.isMember('joe')).rejects.toThrow(/memberships\/joe failed: 502/)
    const closed = orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      token: async () => {
        throw new Error('no App ID')
      },
      fetch: async () => {
        throw new Error('no call')
      },
    })
    await expect(closed.isMember('joe')).rejects.toThrow(GitHubOrgError)
  })
})

describe('the list of the members of the org', () => {
  it('gives each member with the role in the org, from each page', async () => {
    const many = Array.from({ length: 130 }, (_, i) => `m${i}`)
    const { roles } = rolesOf({ owners: ['Joe'], members: many, pending: ['pat'] })
    expect(await roles.members()).toEqual([
      { login: 'Joe', role: 'admin' },
      ...many.map(login => ({ login, role: 'member' })),
    ])
  })

  it('throws a GitHubOrgError when GitHub fails', async () => {
    const { roles } = rolesOf({ owners: ['joe'], failing: 502 })
    await expect(roles.members()).rejects.toBeInstanceOf(GitHubOrgError)
  })
})

describe('the cache of the memberships', () => {
  it('asks GitHub one time for each login in 4 minutes, in any case and at the same time', async () => {
    const { roles, github, later } = rolesOf({ members: ['Lee'] })
    expect(await Promise.all(['lee', 'Lee'].map(login => roles.membership(login)))).toEqual([
      'member',
      'member',
    ])
    later(FOUR_MINUTES - 1)
    expect(await roles.membership('LEE')).toBe('member')
    expect(github.calls.length).toBe(1)
    github.org.members = []
    later(1)
    expect(await roles.membership('lee')).toBeNull()
    expect(github.calls.length).toBe(2)
  })

  it('keeps no failed answer, and forgets a login after invalidate', async () => {
    const { roles, github } = rolesOf({ owners: ['joe'], failing: 502 })
    await expect(roles.membership('joe')).rejects.toBeInstanceOf(GitHubOrgError)
    github.org.failing = undefined
    expect(await roles.membership('joe')).toBe('admin')
    github.org.owners = []
    roles.invalidate('JOE')
    expect(await roles.membership('joe')).toBeNull()
  })

  it('keeps at most 1000 logins', async () => {
    const { roles, github } = rolesOf({ members: ['lee'] })
    await roles.membership('lee')
    for (let i = 0; i < 1000; i++) await roles.membership(`other-${i}`)
    github.calls.length = 0
    await roles.membership('lee')
    expect(github.calls.length).toBe(1)
  })
})

describe('the roles from the grants of Benchdog, behind the org', () => {
  function benchdogOf(org: FakeOrg) {
    const given = rolesOf(org)
    const store = new MemoryGrantStore()
    const reads: string[] = []
    const grantsFor = (login: string) => (reads.push(login), store.grantsFor(login))
    return { ...given, store, reads, source: benchdogRoles(given.roles, { grantsFor }) }
  }

  it('gives a member the stored grants, with the tenant and the deny, to the login as asked', async () => {
    const { source, store } = benchdogOf({ members: ['OctoCat'] })
    await store.grant({ subject: 'octocat', role: Role.TeamMember, tenant: 'KLN' })
    await store.grant({ subject: 'octocat', role: Role.Viewer })
    await store.grant({ subject: 'octocat', role: Role.Viewer, effect: 'deny' })
    expect(await rolesIn(source, 'KLN', 'OctoCat')).toEqual([Role.TeamMember])
    expect(await rolesIn(source, 'ENG', 'OctoCat')).toEqual([])
  })

  it('lets an owner by a grant into each team, as the team kiln-admins does', async () => {
    const { source, store } = benchdogOf({ members: ['lee', 'bo', 'cy'] })
    await store.grant({ subject: 'lee', role: Role.Owner })
    expect(await rolesIn(source, 'KLN', 'lee')).toEqual([Role.Owner, Role.TeamAdmin])
    // A deny grant of the owner role takes the two away. One of the team role takes that one.
    await store.grant({ subject: 'bo', role: Role.Owner })
    await store.grant({ subject: 'bo', role: Role.Owner, effect: 'deny' })
    expect(await rolesIn(source, 'KLN', 'bo')).toEqual([])
    await store.grant({ subject: 'cy', role: Role.Owner })
    await store.grant({ subject: 'cy', role: Role.TeamAdmin, effect: 'deny' })
    expect(await rolesIn(source, 'KLN', 'cy')).toEqual([Role.Owner])
  })

  it('gives a member with no grant no role', async () => {
    const { source } = benchdogOf({ members: ['lee'], teams: { 'kiln-admins': ['lee'] } })
    expect(await source.grantsFor('lee')).toEqual([])
  })

  it('gives a login that is not an active member no role, also with a grant', async () => {
    const { source, store, reads } = benchdogOf({ pending: ['pat'] })
    for (const login of ['pat', 'mallory']) {
      await store.grant({ subject: login, role: Role.Owner })
      expect([login, await source.grantsFor(login)]).toEqual([login, []])
    }
    expect(reads).toEqual([])
  })

  it('gives an org owner the same grants as the teams do, and ignores the stored grants', async () => {
    const { source, store, roles, reads } = benchdogOf({ owners: ['joe'] })
    await store.grant({ subject: 'joe', role: Role.Owner, effect: 'deny' })
    expect(await source.grantsFor('joe')).toEqual(await roles.grantsFor('joe'))
    expect(reads).toEqual([])
  })

  it('ends each role within 4 minutes after the person leaves the org', async () => {
    const { source, store, github, later } = benchdogOf({ members: ['lee'] })
    await store.grant({ subject: 'lee', role: Role.TeamMember })
    expect(await rolesIn(source, 'KLN', 'lee')).toEqual([Role.TeamMember])
    github.org.members = []
    later(FOUR_MINUTES)
    expect(await rolesIn(source, 'KLN', 'lee')).toEqual([])
  })

  it('throws when GitHub fails or when the store fails (fail closed)', async () => {
    const { source, store, github, roles } = benchdogOf({ members: ['lee'], failing: 502 })
    await store.grant({ subject: 'lee', role: Role.TeamMember })
    await expect(source.grantsFor('lee')).rejects.toBeInstanceOf(GitHubOrgError)
    github.org.failing = undefined
    const broken = benchdogRoles(roles, { grantsFor: () => Promise.reject(new Error('no store')) })
    await expect(broken.grantsFor('lee')).rejects.toThrow('no store')
  })

  it('gives the service principal no grant, with no call to GitHub and no read', async () => {
    const { source, github, reads } = benchdogOf({ owners: [SERVICE_ID] })
    expect(await source.grantsFor(SERVICE_ID)).toEqual([])
    expect([github.calls, reads]).toEqual([[], []])
  })

  it('is the source only when KILN_ROLES is benchdog', async () => {
    const { roles, store } = benchdogOf({ teams: { 'kiln-members': ['bo'] } })
    await store.grant({ subject: 'bo', role: Role.TeamGuest })
    const roleOf = (from: 'github' | 'benchdog') =>
      rolesIn(rolesSource(from, roles, store), 'KLN', 'bo')
    expect(await roleOf('github')).toEqual([Role.TeamMember])
    expect(await roleOf('benchdog')).toEqual([Role.TeamGuest])
  })
})
