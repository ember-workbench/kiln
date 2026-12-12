// The settings of the flag sources, as a Till manifest (https://joegaudet.com/till/). The tokens
// and the database URL are secrets: they stay on the Kiln server, and the app never gets them.
import {
  checkEnv,
  defineManifest,
  secret,
  server,
  string,
  url,
  type EnvSource,
} from '@till-ts/core'
import { FlagSourceKind } from './source.ts'

const optional = { optional: true } as const

export const flagManifest = defineManifest({
  /** The environment of the provider that users see. */
  KILN_FLAGS_ENVIRONMENT: server(string, 'production'),
  KILN_BENCHDOG_URL: server(url, undefined, optional),
  KILN_BENCHDOG_TOKEN: secret(string, undefined, optional),
  /** A read-only role on the database of the Django app (waffle_flag, waffle_switch, waffle_sample). */
  KILN_WAFFLE_DATABASE_URL: secret(url, undefined, optional),
  /** Or the Kiln JSON view in the Django app, with its token. */
  KILN_WAFFLE_URL: server(url, undefined, optional),
  KILN_WAFFLE_TOKEN: secret(string, undefined, optional),
  /** The Django admin of the app, such as `https://example.com/admin/`: Operate links to it. */
  KILN_WAFFLE_ADMIN_URL: server(url, undefined, optional),
  KILN_LAUNCHDARKLY_TOKEN: secret(string, undefined, optional),
  KILN_LAUNCHDARKLY_PROJECT: server(string, undefined, optional),
  KILN_UNLEASH_URL: server(url, undefined, optional),
  KILN_UNLEASH_TOKEN: secret(string, undefined, optional),
  KILN_GROWTHBOOK_URL: server(url, 'https://api.growthbook.io'),
  KILN_GROWTHBOOK_TOKEN: secret(string, undefined, optional),
  KILN_STATSIG_TOKEN: secret(string, undefined, optional),
  KILN_VERCEL_TOKEN: secret(string, undefined, optional),
  KILN_VERCEL_PROJECT: server(string, undefined, optional),
  KILN_VERCEL_TEAM: server(string, undefined, optional),
})

export type FlagEnv = ReturnType<typeof readFlagEnv>

/** The typed settings, or a `TillMissingKeysError` with each bad key. */
export function readFlagEnv(source: EnvSource) {
  return checkEnv(flagManifest, source, { where: 'the flag sources of Kiln' })
}

const set = (...values: unknown[]) => values.every(value => value !== undefined)

/** The sources whose keys are all set, in the order of `FlagSourceKind`. */
export function configuredSources(env: FlagEnv): FlagSourceKind[] {
  const ready = new Map<FlagSourceKind, boolean>([
    [FlagSourceKind.Benchdog, set(env.KILN_BENCHDOG_URL, env.KILN_BENCHDOG_TOKEN)],
    [
      FlagSourceKind.Waffle,
      set(env.KILN_WAFFLE_DATABASE_URL) || set(env.KILN_WAFFLE_URL, env.KILN_WAFFLE_TOKEN),
    ],
    [FlagSourceKind.LaunchDarkly, set(env.KILN_LAUNCHDARKLY_TOKEN, env.KILN_LAUNCHDARKLY_PROJECT)],
    [FlagSourceKind.Unleash, set(env.KILN_UNLEASH_URL, env.KILN_UNLEASH_TOKEN)],
    [FlagSourceKind.GrowthBook, set(env.KILN_GROWTHBOOK_TOKEN)],
    [FlagSourceKind.Statsig, set(env.KILN_STATSIG_TOKEN)],
    [FlagSourceKind.VercelFlags, set(env.KILN_VERCEL_TOKEN, env.KILN_VERCEL_PROJECT)],
    // With no flag provider, the deployments of GitHub still give the Live time.
    [FlagSourceKind.Deployments, true],
  ])
  return (FlagSourceKind.values as FlagSourceKind[]).filter(kind => ready.get(kind))
}
