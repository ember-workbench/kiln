// The config of the worker: five keys in the environment of the function (the entity
// WORKER_CONFIG of the plan). The secret and the key never leave the function, and no message
// or log has a value.

export const KEYS = [
  'KILN_APP_ID',
  'KILN_CLIENT_ID',
  'KILN_CLIENT_SECRET',
  'KILN_PRIVATE_KEY',
  'KILN_ALLOWED_ORIGINS',
] as const

/**
 * The optional keys. KILN_OTLP_ENDPOINT is the OTLP/HTTP URL of the OTel Collector of Benchdog
 * Observe, such as `http://collector.railway.internal:4318`. With none, the worker sends no
 * telemetry. Only the Node server (Railway) reads it.
 */
export const OPTIONAL_KEYS = ['KILN_OTLP_ENDPOINT'] as const

export interface WorkerConfig {
  appId: number
  clientId: string
  clientSecret: string
  /** The PEM text of the private key of the app. */
  privateKey: string
  /** The origins of the PWA that may call the auth routes. */
  allowedOrigins: string[]
}

export class ConfigError extends Error {
  override name = 'ConfigError'
}

/** @throws ConfigError with the names of the keys that are missing or bad, never their values. */
export function readConfig(env: Record<string, string | undefined>): WorkerConfig {
  const missing = KEYS.filter(key => !env[key]?.trim())
  if (missing.length > 0) throw new ConfigError(`The worker has no ${missing.join(', ')}`)
  const appId = Number(env.KILN_APP_ID)
  if (!Number.isInteger(appId) || appId < 1)
    throw new ConfigError('KILN_APP_ID must be the app ID, a positive integer')
  return {
    appId,
    clientId: env.KILN_CLIENT_ID!.trim(),
    clientSecret: env.KILN_CLIENT_SECRET!.trim(),
    // A host that keeps one line per value can give the key with \n in place of each line end.
    privateKey: env.KILN_PRIVATE_KEY!.replace(/\\n/g, '\n'),
    allowedOrigins: env
      .KILN_ALLOWED_ORIGINS!.split(',')
      .map(origin => origin.trim())
      .filter(Boolean),
  }
}
