// The deploy of the worker on Railway: worker/Dockerfile bundles src/main.ts with esbuild and
// runs it in plain Node. This test bundles it the same way, starts it, and calls a route. It also
// checks that railway.json and the Railyard spec agree with the Dockerfile and the port.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'

const worker = join(import.meta.dirname, '..')
const read = (file: string) => JSON.parse(readFileSync(join(worker, file), 'utf8'))
const BANNER =
  "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"

describe('the worker as Railway deploys it', () => {
  it('starts from the bundle of src/main.ts and answers on PORT', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'kiln-worker-')), 'main.mjs')
    await build({
      entryPoints: [join(worker, 'src/main.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node24',
      outfile: out,
      logLevel: 'silent',
      // The OpenTelemetry modules are CommonJS: the ESM bundle needs `require`, as in package.json.
      banner: { js: BANNER },
    })
    // PORT 0: the system gives a free port, and the worker logs it.
    const child = spawn(process.execPath, [out], { env: { PORT: '0' }, stdio: 'pipe' })
    try {
      const port = await new Promise<string>((resolve, reject) => {
        child.stdout.on('data', (data: Buffer) => {
          const found = /listens on port (\d+)/.exec(String(data))
          if (found) resolve(found[1]!)
        })
        child.on('exit', code => reject(new Error(`the worker stopped with ${code}`)))
      })
      const res = await fetch(`http://127.0.0.1:${port}/health`)
      // With no settings, the worker names the missing keys.
      expect(res.status).toBe(500)
      expect((await res.json()).error).toMatch(/KILN_APP_ID/)
    } finally {
      child.kill()
    }
  })

  it('has railway.json with the Dockerfile and the /health check', () => {
    const config = read('railway.json')
    expect(config.build.builder).toBe('DOCKERFILE')
    expect(existsSync(join(worker, '..', config.build.dockerfilePath))).toBe(true)
    expect(config.deploy.healthcheckPath).toBe('/health')
  })

  it('has a Railyard spec with the same Dockerfile, the port of the domain, and no secret', () => {
    const { services } = read('railyard.json')
    const service = services['kiln-auth']
    expect(service.variables.RAILWAY_DOCKERFILE_PATH).toBe(
      read('railway.json').build.dockerfilePath,
    )
    expect(service.domain.port).toBe(Number(service.variables.PORT))
    expect(Object.keys(service.variables)).not.toContain('KILN_CLIENT_SECRET')
    expect(Object.keys(service.variables)).not.toContain('KILN_PRIVATE_KEY')
  })

  it('bundles with the same banner as the test, and sends telemetry to the Collector', () => {
    expect(read('package.json').scripts.bundle).toContain(`--banner:js=${BANNER}`)
    const { services } = read('railyard.json')
    expect(services['kiln-auth'].variables.KILN_OTLP_ENDPOINT).toBe(
      'http://collector.railway.internal:4318',
    )
  })
})
