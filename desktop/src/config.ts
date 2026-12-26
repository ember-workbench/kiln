// The settings of the main process, from the environment (FR-2, FR-29).
// https://github.com/electron/electron/blob/v45.6.1/docs/api/app.md (app.isPackaged)

/** The auth worker of the Kiln team: the same URL as HOSTED_SERVER of @kiln/web. */
export const HOSTED_SERVER = 'https://kiln-auth.ember-workbench.dev'

/**
 * The client ID of the Kiln GitHub App. It is not a secret. FW-1 gives it when the owner makes
 * the app; until then, a build signs in with the app only with KILN_CLIENT_ID.
 */
export const HOSTED_CLIENT_ID: string | null = 'Iv23li90RjebJMqZimsq'

/**
 * The command of the agent of an interview (K-4): the ACP adapter of Claude Code, at a fixed
 * version. It uses the login of Claude Code of the user.
 * shortcut: a packaged app needs npx on its PATH, bundle the adapter when users have no Node.js.
 */
export const AGENT_COMMAND: readonly string[] = [
  'npx',
  '-y',
  '@agentclientprotocol/claude-agent-acp@0.118.0',
]

export interface DesktopConfig {
  clientId: string | null
  /** The auth worker that refreshes a token of the app: the hosted one, or a team's (FR-29). */
  server: string
  /** Only in a build that is not packaged: the fake GitHub of the smoke test. */
  githubUrl?: string
  apiUrl?: string
  /** The command of the agent of an interview, and its arguments. */
  agent: readonly string[]
}

/** The settings of the smoke test. A packaged app does not read them. */
function devConfig(env: Record<string, string | undefined>): Partial<DesktopConfig> {
  const config: Partial<DesktopConfig> = {}
  if (env.KILN_DEV_GITHUB_URL) config.githubUrl = env.KILN_DEV_GITHUB_URL
  if (env.KILN_DEV_API_URL) config.apiUrl = env.KILN_DEV_API_URL
  if (env.KILN_DEV_AGENT) config.agent = ['node', env.KILN_DEV_AGENT]
  return config
}

export function desktopConfig(
  env: Record<string, string | undefined>,
  packaged: boolean,
): DesktopConfig {
  return {
    clientId: env.KILN_CLIENT_ID || HOSTED_CLIENT_ID,
    server: env.KILN_SERVER || HOSTED_SERVER,
    agent: AGENT_COMMAND,
    // A packaged app sends the tokens only to GitHub, and runs only its own agent.
    ...(packaged ? {} : devConfig(env)),
  }
}
