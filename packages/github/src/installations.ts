// The connections of the Kiln GitHub App: its installs that the user can see. The answers are the
// answers of GET /user/installations and GET /user/installations/{installation_id}/repositories,
// with the user token of the app.
// https://docs.github.com/rest/apps/installations#list-app-installations-accessible-to-the-user-access-token
// https://docs.github.com/rest/apps/installations#list-repositories-accessible-to-the-user-access-token
// tests/rest.test.ts checks each field against the description of @octokit/openapi 24.0.0.
import { defineValue, nodes, num, one, readValue, text } from './values.ts'

/** The fields of the schema `installation` that Kiln reads. */
export interface InstallationWire {
  id: number
  account: { login: string }
  /** `User` or `Organization`. */
  target_type: string
  /** `all` or `selected`. */
  repository_selection: string
  created_at: string
}

const AccountValue = defineValue<InstallationWire['account']>('installation-account', {
  login: text(),
})

const InstallationValue = defineValue<InstallationWire>('installation', {
  id: num(),
  account: one(AccountValue),
  target_type: text(),
  repository_selection: text(),
  created_at: text(),
})

const InstallationsValue = defineValue<{
  total_count: number
  installations: readonly InstallationWire[]
}>('installations', { total_count: num(), installations: nodes(one(InstallationValue)) })

const RepositoryCountValue = defineValue<{ total_count: number }>('installation-repositories', {
  total_count: num(),
})

/**
 * The installs of an answer of GET /user/installations. Kiln drops a bad install, such as an
 * install on an enterprise (its account has no login), and counts it in `dropped`.
 */
export function readInstallations(raw: unknown): {
  installations: readonly InstallationWire[]
  dropped: number
} {
  const { value, dropped } = readValue(InstallationsValue, raw)
  return { installations: value.installations, dropped: dropped.length }
}

/** The count of the repositories of an install that the user can see. */
export function readRepositoryCount(raw: unknown): number {
  return readValue(RepositoryCountValue, raw).value.total_count
}

/** One install of the Kiln GitHub App, as the Connections settings show it. */
export interface Connection {
  id: number
  /** The login of the user account or of the organization. */
  login: string
  kind: 'user' | 'org'
  /** `all`, the count of the selected repositories, or null when GitHub did not give it. */
  repositories: 'all' | number | null
  installedAt: string
  /** The settings page of the install on GitHub, where the user changes its repositories. */
  settingsUrl: string
}

/** The page of GitHub where the user installs the Kiln GitHub App on one more account. */
export const ADD_CONNECTION_URL = 'https://github.com/apps/kiln-github/installations/new'

const e = encodeURIComponent

/**
 * The settings page of an install. GitHub lets only a personal access token remove one repository
 * from an install, so Kiln links to this page.
 */
export function settingsUrlOf({ id, login, kind }: Pick<Connection, 'id' | 'login' | 'kind'>) {
  return kind === 'user'
    ? `https://github.com/settings/installations/${id}`
    : `https://github.com/organizations/${e(login)}/settings/installations/${id}`
}

/** The connections of the installs, with the count of each install of selected repositories. */
export function connectionsOf(
  installations: readonly InstallationWire[],
  counts: ReadonlyMap<number, number>,
): Connection[] {
  return installations.map(install => {
    const kind = install.target_type === 'Organization' ? 'org' : 'user'
    const { id } = install
    const login = install.account.login
    return {
      id,
      login,
      kind,
      repositories: install.repository_selection === 'all' ? 'all' : (counts.get(id) ?? null),
      installedAt: install.created_at,
      settingsUrl: settingsUrlOf({ id, login, kind }),
    }
  })
}
