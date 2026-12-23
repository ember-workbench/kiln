import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import {
  ADD_CONNECTION_URL,
  connectionsOf,
  REST,
  readInstallations,
  readRepositoryCount,
  settingsUrlOf,
  UnreadableAnswer,
} from '@kiln/github'

// The answers of the description of @octokit/openapi 24.0.0: no answer comes from memory.
const require = createRequire(import.meta.url)
const description = JSON.parse(
  readFileSync(require.resolve('@octokit/openapi/generated/api.github.com.json'), 'utf8'),
) as { components: { examples: Record<string, { value: unknown }> } }
const example = (name: string) => structuredClone(description.components.examples[name]!.value)

describe('the connections of the Kiln GitHub App', () => {
  it('reads the example answer of GET /user/installations', () => {
    const { installations, dropped } = readInstallations(
      example('base-installation-for-auth-user-paginated'),
    )
    expect(dropped).toBe(0)
    expect(installations.map(i => [i.id, i.account.login, i.repository_selection])).toEqual([
      [1, 'octocat', 'all'],
      [3, 'octocat', 'all'],
    ])
  })

  it('drops an install with no login, such as an install on an enterprise', () => {
    const answer = example('base-installation-for-auth-user-paginated') as {
      installations: { account: Record<string, unknown> }[]
    }
    delete answer.installations[1]!.account['login']
    const { installations, dropped } = readInstallations(answer)
    expect(installations).toHaveLength(1)
    expect(dropped).toBe(1)
  })

  it('refuses an answer with no list', () => {
    expect(() => readInstallations({ total_count: 1 })).toThrow(UnreadableAnswer)
  })

  it('reads the count of the repositories of an install', () => {
    expect(readRepositoryCount({ total_count: 3, repositories: [] })).toBe(3)
    expect(() => readRepositoryCount({})).toThrow(UnreadableAnswer)
  })

  it('makes a connection of each install, with its settings page on GitHub', () => {
    const { installations } = readInstallations({
      total_count: 2,
      installations: [
        {
          id: 61001,
          account: { login: 'joegaudet', type: 'User' },
          target_type: 'User',
          repository_selection: 'selected',
          created_at: '2026-12-04T10:00:00Z',
        },
        {
          id: 61002,
          account: { login: 'ember-workbench', type: 'Organization' },
          target_type: 'Organization',
          repository_selection: 'all',
          created_at: '2026-12-06T10:00:00Z',
        },
      ],
    })
    expect(connectionsOf(installations, new Map([[61001, 3]]))).toEqual([
      {
        id: 61001,
        login: 'joegaudet',
        kind: 'user',
        repositories: 3,
        installedAt: '2026-12-04T10:00:00Z',
        settingsUrl: 'https://github.com/settings/installations/61001',
      },
      {
        id: 61002,
        login: 'ember-workbench',
        kind: 'org',
        repositories: 'all',
        installedAt: '2026-12-06T10:00:00Z',
        settingsUrl:
          'https://github.com/organizations/ember-workbench/settings/installations/61002',
      },
    ])
  })

  it('gives an unknown count of repositories as null', () => {
    const { installations } = readInstallations({
      total_count: 1,
      installations: [
        {
          id: 7,
          account: { login: 'a' },
          target_type: 'User',
          repository_selection: 'selected',
          created_at: '2026-12-04T10:00:00Z',
        },
      ],
    })
    expect(connectionsOf(installations, new Map())[0]!.repositories).toBeNull()
  })

  it('puts each value of a link through encodeURIComponent', () => {
    expect(settingsUrlOf({ id: 5, login: 'a/b', kind: 'org' })).toBe(
      'https://github.com/organizations/a%2Fb/settings/installations/5',
    )
    expect(ADD_CONNECTION_URL).toBe('https://github.com/apps/kiln-github/installations/new')
    expect(REST.userInstallations.path(2)).toBe('/user/installations?per_page=100&page=2')
    expect(REST.installationRepositories.path(61001)).toBe(
      '/user/installations/61001/repositories?per_page=1',
    )
  })
})
