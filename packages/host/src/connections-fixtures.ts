// The recorded answers of the Connections settings: the two installs of the Kiln GitHub App of
// the demo user, as GET /user/installations gives them (the schema `installation` of
// @octokit/openapi 24.0.0, with the fields that Kiln reads and a few more).
import { REST } from '@kiln/github'
import { CONNECTIONS_PATH, DISCONNECT_PATH, removePath } from './connections.ts'
import type { DemoStore } from './demo-store.ts'
import type { FakeHost } from './fake-host.ts'

const account = (login: string, type: 'User' | 'Organization') => ({
  login,
  type,
  html_url: `https://github.com/${login}`,
})

/** The installs of the demo: the account of the user with 3 repositories, and an organization. */
export const DEMO_INSTALLATIONS = Object.freeze([
  {
    id: 61001,
    account: account('joegaudet', 'User'),
    target_type: 'User',
    repository_selection: 'selected',
    app_slug: 'kiln-github',
    created_at: '2026-12-04T15:12:00Z',
    updated_at: '2026-12-04T15:12:00Z',
  },
  {
    id: 61002,
    account: account('ember-workbench', 'Organization'),
    target_type: 'Organization',
    repository_selection: 'all',
    app_slug: 'kiln-github',
    created_at: '2026-12-06T09:40:00Z',
    updated_at: '2026-12-06T09:40:00Z',
  },
])

/** The count of the selected repositories of each install of the demo. */
const REPOSITORY_COUNTS: Readonly<Record<number, number>> = { 61001: 3 }

/**
 * Records the answers of the Connections settings on a FakeHost: GitHub reads the store, and the
 * Kiln server removes from it. With `server: false`, the host has no Kiln server (the desktop).
 */
export function serveConnections(
  host: FakeHost,
  store: DemoStore,
  { server = true, remove = true, disconnect = true } = {},
): FakeHost {
  host.respond(
    `${REST.userInstallations.method.value} ${REST.userInstallations.path(1)}`,
    () => ({ data: store.installations() }),
  )
  for (const [id, count] of Object.entries(REPOSITORY_COUNTS))
    host.respond(
      `${REST.installationRepositories.method.value} ${REST.installationRepositories.path(Number(id))}`,
      { data: { total_count: count, repositories: [] } },
    )
  if (!server) return host
  host.serve('GET', CONNECTIONS_PATH, 200, { remove, disconnect })
  for (const { id } of DEMO_INSTALLATIONS)
    host.serve('POST', removePath(id), () => store.removeInstallation(id))
  return host.serve('POST', DISCONNECT_PATH, 200, { disconnected: true })
}
