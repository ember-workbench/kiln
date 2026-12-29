// The Observe redaction rules of Kiln (OBSERVE.md section 4), for Node and for the browser: this
// module imports no OpenTelemetry code. The exporters of kiln-server and kiln-auth and the RUM
// core of the PWA apply them before a record leaves.
import type { ObserveRules } from '@benchdog-ts/core'

/** The header names and the attribute keys whose value is always a secret. */
const SECRET_KEYS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-hub-signature-256',
  'x-benchdog-signature',
  'x-kiln-signature',
  'linear-signature',
  'x-clickhouse-key',
  'token',
  'access_token',
  'refresh_token',
  'client_secret',
  'private_key',
  'password',
  'secret',
  'session',
]

/** The query parameters whose value is a secret: the OAuth code and state, and each token. */
const SECRET_PARAMS = [
  'code',
  'state',
  'token',
  'access_token',
  'refresh_token',
  'client_secret',
  'password',
  'secret',
  'key',
  'session',
]

/**
 * The Observe redaction rules of Kiln (OBSERVE.md section 4). The exporters apply them to each
 * span attribute, each span event and each log record before the export. Each rule masks, so the
 * rules need no salt.
 */
export const KILN_RULES: ObserveRules = {
  redact: [
    { id: 'kiln-secret-keys', action: 'mask', keys: SECRET_KEYS },
    { id: 'kiln-detected', action: 'mask', detect: ['jwt', 'api_key', 'email'] },
    {
      id: 'kiln-query-secrets',
      action: 'mask',
      pattern: `(?<=[?&#](?:${SECRET_PARAMS.join('|')})=)[^&#\\s"']+`,
    },
    // The user and the password of a URL, such as the ClickHouse URL.
    { id: 'kiln-url-user', action: 'mask', pattern: `(?<=://)[^/@\\s:]+:[^/@\\s]+(?=@)` },
    { id: 'kiln-bearer', action: 'mask', pattern: `(?<=[Bb]earer )[A-Za-z0-9._~+/=-]+` },
    // A Kiln session (`s_`), agent token (`a_`) or room token (`r_`): 24 random bytes in base64url.
    {
      id: 'kiln-tokens',
      action: 'mask',
      pattern: `(?<![A-Za-z0-9_-])[sar]_[A-Za-z0-9_-]{32}(?![A-Za-z0-9_-])`,
    },
    // The service token of Benchdog.
    {
      id: 'kiln-benchdog-token',
      action: 'mask',
      pattern: `(?<![A-Za-z0-9_-])bd_[A-Za-z0-9_]{16,}`,
    },
  ],
}
