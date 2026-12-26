// The deploy of the Kiln server on Railway (Kiln Railway plan R1). server/Dockerfile bundles the
// server, and the server runs the migrations before it opens its port. This test checks that
// railway.json and the Railyard spec agree with the Dockerfile, the port and the database config.
// The keys of railway.json: https://docs.railway.com/reference/config-as-code
// The variable references: https://docs.railway.com/guides/variables#reference-variables
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DatabaseProvider, databaseConfig } from '@kiln/db'
import { flagManifest } from '@kiln/flags'
import { serverManifest, standaloneManifest } from '../src/config.ts'

const server = join(import.meta.dirname, '..')
const read = (file: string) => JSON.parse(readFileSync(join(server, file), 'utf8'))
const dockerfile = readFileSync(join(server, 'Dockerfile'), 'utf8')

interface Service {
  image?: string
  repo?: string
  branch?: string
  variables?: Record<string, string>
  volume?: { mountPath: string }
  domain?: { port?: number; custom?: string }
}

const spec = read('railyard.json') as {
  projectId: string
  environmentId: string
  services: Record<string, Service>
}
const postgres = spec.services.postgres!
const kiln = spec.services['kiln-server']!
const variablesOf = (service: Service) => service.variables ?? {}

/** A value with `${{...}}` in it is a reference, which Railway fills. It is not a secret. */
const isReference = (value: string) => /\$\{\{[^}]+\}\}/.test(value)

describe('the server as Railway deploys it', () => {
  it('has railway.json with the Dockerfile, the watch paths and the /health check', () => {
    const config = read('railway.json')

    expect(config.build.builder).toBe('DOCKERFILE')
    expect(config.build.dockerfilePath).toBe('server/Dockerfile')
    expect(existsSync(join(server, '..', config.build.dockerfilePath))).toBe(true)
    expect(config.build.watchPatterns).toEqual(['server/**', 'packages/**', 'pnpm-lock.yaml'])
    expect(config.deploy.healthcheckPath).toBe('/health')
  })

  it('has a Railyard spec with placeholders for the project and the environment', () => {
    expect(spec.projectId).toMatch(/^<.+>$/)
    expect(spec.environmentId).toMatch(/^<.+>$/)
    expect(Object.keys(spec.services).sort()).toEqual(['kiln-server', 'postgres'])
  })

  it('runs Postgres 17 from its image, with its data on a volume', () => {
    expect(postgres.image).toMatch(/^postgres:17(\.|$|-)/)
    expect(postgres.repo).toBeUndefined()
    const mountPath = postgres.volume?.mountPath
    expect(mountPath).toBe('/var/lib/postgresql/data')
    // A new volume has lost+found at its root, so the data goes into a folder of the volume.
    expect(variablesOf(postgres).PGDATA?.startsWith(`${mountPath}/`)).toBe(true)
  })

  it('builds kiln-server from main of the repo with the same Dockerfile, on the port of the domain', () => {
    const variables = variablesOf(kiln)

    expect(kiln.repo).toBe('joegaudet/kiln')
    expect(kiln.branch).toBe('main')
    expect(variables.RAILWAY_DOCKERFILE_PATH).toBe(read('railway.json').build.dockerfilePath)
    expect(kiln.domain?.port).toBe(Number(variables.PORT))
    expect(dockerfile).toContain(`EXPOSE ${variables.PORT}`)
  })

  it('puts the files of the Benchdog dashboard in the image, and names their folder', () => {
    expect(dockerfile).toContain(
      'cp -rL server/node_modules/@benchdog-ts/dashboard/dist /kiln/dashboard',
    )
    expect(dockerfile).toContain('COPY --from=build /kiln/dashboard ./dashboard')
    expect(dockerfile).toMatch(/^ENV .*KILN_BENCHDOG_DASHBOARD_DIR=\/kiln\/dashboard/m)
  })

  it('connects kiln-server to Postgres on the private network, with no TLS', () => {
    const url = variablesOf(kiln).KILN_DATABASE_URL!
    expect(url).toBe('${{postgres.DATABASE_URL}}')
    // Fill the references of the Postgres service as Railway does, with a sample password.
    const filled = variablesOf(postgres).DATABASE_URL!.replace(
      /\$\{\{(\w+)\}\}/g,
      (_, name: string) =>
        ({
          POSTGRES_USER: variablesOf(postgres).POSTGRES_USER!,
          POSTGRES_PASSWORD: 'sample',
          POSTGRES_DB: variablesOf(postgres).POSTGRES_DB!,
          RAILWAY_PRIVATE_DOMAIN: 'postgres.railway.internal',
        })[name] ?? `<${name}>`,
    )
    const config = databaseConfig({ KILN_DATABASE_URL: filled })

    expect(config.provider).toBe(DatabaseProvider.Railway)
    expect(config.tls.value).toBe('off')
  })

  it('lets the site on ember-workbench.dev, joegaudet.com and the desktop app call the server', () => {
    expect(variablesOf(kiln)['KILN_ALLOWED_ORIGINS']!.split(',')).toEqual([
      'https://ember-workbench.dev',
      'https://joegaudet.com',
      'kiln://app',
    ])
  })

  it('gives kiln-server the GitHub org of the roles and the ID of the Kiln GitHub App, and no key', () => {
    const variables = variablesOf(kiln)
    expect(variables).toMatchObject({
      KILN_GITHUB_ORG: 'Ember-Workbench',
      KILN_TEAM_PREFIX: 'kiln-',
      KILN_BENCHDOG_TEAM_PREFIX: 'benchdog-',
      KILN_APP_ID: '6090073',
    })
    // Railway holds the private key of the app. KILN_OWNERS is gone: the org gives the owners.
    expect(Object.keys(variables)).not.toContain('KILN_PRIVATE_KEY')
    expect(Object.keys(variables)).not.toContain('KILN_OWNERS')
    const keys = [
      ...Object.keys(serverManifest.keys),
      ...Object.keys(standaloneManifest.keys),
      ...Object.keys(flagManifest.keys),
    ]
    for (const name of Object.keys(variables).filter(name => name.startsWith('KILN_')))
      expect([name, keys.includes(name)]).toEqual([name, true])
  })

  it('sends the telemetry of kiln-server to the Collector on the private network', () => {
    expect(variablesOf(kiln).KILN_OTLP_ENDPOINT).toBe('http://collector.railway.internal:4318')
    // The ClickHouse URL has a password, so Railway holds it.
    expect(Object.keys(variablesOf(kiln))).not.toContain('KILN_OBSERVE_CLICKHOUSE_URL')
  })

  it('has no secret: each secret is a reference, or Railway holds it', () => {
    for (const service of Object.values(spec.services)) {
      const variables = variablesOf(service)
      for (const name of [
        'POSTGRES_PASSWORD',
        'CRON_SECRET',
        'KILN_GITHUB_WEBHOOK_SECRET',
        'KILN_WEBHOOK_KEY',
      ])
        expect(Object.keys(variables)).not.toContain(name)
      for (const [name, value] of Object.entries(variables))
        if (/SECRET|PASSWORD|TOKEN|KEY|_URL$/.test(name)) expect(isReference(value)).toBe(true)
    }
  })
})
