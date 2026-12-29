// The settings of the Kiln server, as a Till manifest (https://joegaudet.com/till/). The
// database URLs are secrets. `databaseConfig` of @kiln/db reads the KILN_DATABASE_* keys and
// checks each value: the manifest only names them, so a missing key stops the start.
import {
  checkEnv,
  defineManifest,
  int,
  oneOf,
  secret,
  server,
  string,
  url,
  type EnvSource,
} from '@till-ts/core'
import { ROLES_FROM } from './org-roles.ts'
import { LUMBERYARD, policyWith } from './policy.ts'

const optional = { optional: true } as const

export const serverManifest = defineManifest({
  /** The Postgres of the server. With Neon or Supabase, the pooled URL. */
  KILN_DATABASE_URL: secret(string),
  /** The URL of the migrations and of the LISTEN of the Dovetail bus. Kiln finds it for Neon. */
  KILN_DATABASE_DIRECT_URL: secret(string, undefined, optional),
  KILN_DATABASE_TLS: server(string, undefined, optional),
  KILN_DATABASE_CA: server(string, undefined, optional),
  KILN_DATABASE_CA_FILE: server(string, undefined, optional),
  KILN_DATABASE_POOL_MODE: server(string, undefined, optional),
  KILN_DATABASE_POOL_MAX: server(string, undefined, optional),
  KILN_DATABASE_CONNECT_TIMEOUT_MS: server(string, undefined, optional),
  /** The REST API of GitHub, for GET /user. */
  KILN_GITHUB_API_URL: server(url, 'https://api.github.com'),
  /** The origins of the PWA and of the desktop app (`kiln://app`), with commas. */
  KILN_ALLOWED_ORIGINS: server(string),
  /**
   * The source of the roles of Kiln and of the Benchdog dashboard: `github` (the teams of the
   * org) or `benchdog` (the grants of Benchdog, only for an active member of the org).
   */
  KILN_ROLES: server(oneOf(ROLES_FROM), 'github'),
  /**
   * The GitHub org of the roles of Kiln and of the Benchdog dashboard (ADR "Kiln
   * takes roles from GitHub org teams"). The Kiln GitHub App must be installed on it with the
   * organization permission Members: read. The pull requests in its repos move issues (FR-15).
   */
  KILN_GITHUB_ORG: server(string, 'Ember-Workbench'),
  /** The start of the Kiln teams of the org: `<prefix>admins` and `<prefix>members`. */
  KILN_TEAM_PREFIX: server(string, 'kiln-'),
  /**
   * The start of the Benchdog teams of the org: `<prefix>admins`, `<prefix>approvers`,
   * `<prefix>editors` and `<prefix>viewers` give the roles of the dashboard.
   */
  KILN_BENCHDOG_TEAM_PREFIX: server(string, 'benchdog-'),
  /**
   * The App ID of the Kiln GitHub App (a number), for the installation token of the role
   * lookups and for the Remove button of the Connections settings. With no ID or no key, no person
   * has a role (fail closed), and the app shows no Remove button. It is text here, because
   * `databaseConfig` reads this env as text.
   */
  KILN_APP_ID: server(string, undefined, optional),
  /** The private key of the Kiln GitHub App (PEM). A value with `\n` for each line end works. */
  KILN_PRIVATE_KEY: secret(string, undefined, optional),
  /** Vercel sends it in the `Authorization` header of each cron job (the poll of the flags). */
  CRON_SECRET: secret(string, undefined, optional),
  /**
   * The webhook secret of the Kiln GitHub App. The pull request events move issues (FR-15).
   * With no secret, the server refuses each event.
   */
  KILN_GITHUB_WEBHOOK_SECRET: secret(string, undefined, optional),
  /**
   * The secret of the webhook channel of Benchdog: its audit sink posts each entry to
   * POST /hooks/benchdog (FR-19, FR-20). With no secret, the server refuses each entry.
   */
  KILN_BENCHDOG_WEBHOOK_SECRET: secret(string, undefined, optional),
  /**
   * 32 random bytes in base64. The server seals each Linear API key of a Linear-backed team with
   * it (FR-27). With no key, the server links no team to Linear.
   */
  KILN_LINEAR_TOKEN_KEY: secret(string, undefined, optional),
  /** The signing secret of the Linear webhook. With no secret, the server refuses each event. */
  KILN_LINEAR_WEBHOOK_SECRET: secret(string, undefined, optional),
  /**
   * 32 random bytes in base64. The server seals the signing secret of each webhook out with it
   * (FR-29). With no key, the server makes no webhook.
   */
  KILN_WEBHOOK_KEY: secret(string, undefined, optional),
  /**
   * The public URL of this server, such as `https://kiln-api.ember-workbench.dev`. The dashboard
   * of Benchdog at /benchdog/ calls the server from this origin. The CSRF rule of /benchdog/api
   * and the callback of the sign-in use it. With no URL, the server refuses each write by cookie.
   */
  KILN_PUBLIC_URL: server(url, undefined, optional),
  /**
   * The client ID of the Kiln GitHub App, for the sign-in of the dashboard (web flow) and for the
   * check of the token of POST /session. It is the app of the auth worker (KILN_CLIENT_ID).
   */
  KILN_CLIENT_ID: server(string, undefined, optional),
  /** The client secret of the Kiln GitHub App. With no secret, the dashboard has no sign-in. */
  KILN_CLIENT_SECRET: secret(string, undefined, optional),
  /**
   * The folder of the dashboard files. The Docker image sets it, because the bundle has no
   * node_modules. With no value, the folder of `@benchdog-ts/dashboard`.
   */
  KILN_BENCHDOG_DASHBOARD_DIR: server(string, undefined, optional),
  /** The GraphQL API of Linear. */
  KILN_LINEAR_API_URL: server(url, 'https://api.linear.app/graphql'),
  /**
   * The ClickHouse of Benchdog Observe, with its user and password, such as
   * `http://benchdog:<password>@clickhouse.railway.internal:8123`. The Observe pages of the
   * dashboard at /benchdog/ read it. With no URL, the Observe pages answer 404.
   */
  KILN_OBSERVE_CLICKHOUSE_URL: secret(string, undefined, optional),
  /**
   * The origin of a host app that signs a person in and calls this server with a token of its own
   * (ADR 0015): the `iss` of the token. Its keys are at `<origin>/.well-known/jwks.json`. It is an
   * https origin (http only on this computer). With no value, the server accepts no host token.
   */
  KILN_HOST_ISSUER: server(string, undefined, optional),
  /**
   * The other apps that get their roles here, with commas, such as `notes,wiki` (ADR 0015). Each one
   * gives the roles `<app>-owner`, `<app>-editor` and `<app>-member`. Lumberyard is in the code.
   */
  KILN_ROLE_APPS: server(string, undefined, optional),
  /**
   * The secret of each app for GET /service/roles, as `<app>=<secret>` with commas. A secret has 32
   * characters or more, and no space and no comma. An app with no secret cannot read its roles.
   */
  KILN_ROLE_APP_SECRETS: secret(string, undefined, optional),
})

/**
 * The keys of a server of your own only (`src/main.ts`, FR-30). Vercel does not read them. They
 * are not in `serverManifest`, because `databaseConfig` reads that env as text.
 */
export const standaloneManifest = defineManifest({
  PORT: server(int, 3000),
  /** The Docker image listens on each interface. */
  HOST: server(string, '0.0.0.0'),
  /**
   * The OTLP/HTTP URL of the OTel Collector of Benchdog Observe, such as
   * `http://collector.railway.internal:4318`. With no URL, the server sends no telemetry.
   */
  KILN_OTLP_ENDPOINT: server(url, undefined, optional),
})

/** The port, the host and the Collector of a server of your own. */
export function readStandaloneEnv(source: EnvSource) {
  return checkEnv(standaloneManifest, source, { where: 'the Kiln server of your own' })
}

export type ServerEnv = ReturnType<typeof readServerEnv>

/**
 * The typed settings, or a `TillMissingKeysError` that names each bad key and no value. The keys
 * of ADR 0015 stop the start here too, before a migration runs.
 */
export function readServerEnv(source: EnvSource) {
  const env = checkEnv(serverManifest, source, { where: 'the Kiln server' })
  hostIssuer(env)
  // The service token writes flags, so no app can have it as its secret.
  for (const [app, value] of roleApps(env).secrets)
    if (value === source['KILN_BENCHDOG_TOKEN'])
      throw new Error(`KILN_ROLE_APP_SECRETS: the secret of "${app}" is KILN_BENCHDOG_TOKEN`)
  return env
}

const commaList = (value: string) =>
  value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)

export function allowedOrigins(env: ServerEnv): string[] {
  return commaList(env.KILN_ALLOWED_ORIGINS)
}

/** The origin of KILN_PUBLIC_URL, or null. */
export function publicOrigin(env: ServerEnv): string | null {
  return env.KILN_PUBLIC_URL ? new URL(env.KILN_PUBLIC_URL).origin : null
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The origin of KILN_HOST_ISSUER, or null with no host app. */
export function hostIssuer(env: Pick<ServerEnv, 'KILN_HOST_ISSUER'>): string | null {
  const value = env.KILN_HOST_ISSUER
  if (!value) return null
  const url = URL.canParse(value) ? new URL(value) : null
  // The keys of the tokens come from this origin, so nobody on the network may change them.
  const safe =
    url?.protocol === 'https:' || (url?.protocol === 'http:' && LOOPBACK.has(url.hostname))
  if (!url || !safe || url.href !== `${url.origin}/`)
    throw new Error('KILN_HOST_ISSUER is not an https origin, such as https://host.example')
  return url.origin
}

export interface RoleApps {
  /** The apps of KILN_ROLE_APPS. */
  apps: string[]
  /** The secret of each app that can call GET /service/roles, also Lumberyard. */
  secrets: ReadonlyMap<string, string>
}

/** A secret goes into a bearer header: 32 characters or more, with no space and no comma. */
const APP_SECRET = /^[^\s,]{32,}$/

/** The other apps of the policy and their secrets. An error names the app, never a secret. */
export function roleApps(
  env: Pick<ServerEnv, 'KILN_ROLE_APPS' | 'KILN_ROLE_APP_SECRETS'>,
): RoleApps {
  const apps = commaList(env.KILN_ROLE_APPS ?? '')
  try {
    policyWith(apps)
  } catch (error) {
    throw new Error(`KILN_ROLE_APPS: ${(error as Error).message}`, { cause: error })
  }
  return { apps, secrets: appSecrets(env.KILN_ROLE_APP_SECRETS ?? '', apps) }
}

/** The secret of each app in the text of KILN_ROLE_APP_SECRETS. */
function appSecrets(text: string, apps: readonly string[]): Map<string, string> {
  const secrets = new Map<string, string>()
  for (const [index, entry] of commaList(text).entries()) {
    const wrong = (words: string) => new Error(`KILN_ROLE_APP_SECRETS: ${words}`)
    const at = entry.indexOf('=')
    if (at < 1) throw wrong(`entry ${index + 1} is not <app>=<secret>`)
    const app = entry.slice(0, at)
    const value = entry.slice(at + 1)
    if (app !== LUMBERYARD && !apps.includes(app))
      throw wrong(`entry ${index + 1} names no app of KILN_ROLE_APPS`)
    if (secrets.has(app)) throw wrong(`"${app}" has two secrets`)
    if (!APP_SECRET.test(value))
      throw wrong(`the secret of "${app}" has 32 characters or more, with no space`)
    // The secret names the caller, so two apps with one secret can read the roles of each other.
    if ([...secrets.values()].includes(value)) throw wrong(`"${app}" has the secret of another app`)
    secrets.set(app, value)
  }
  return secrets
}
