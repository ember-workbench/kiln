import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { expect, it } from 'vitest'
import { withFrontend } from '../src/frontend.ts'

it('packages the portable PWA only in the self-hosted release target', () => {
  const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8')
  expect(dockerfile).toMatch(/FROM api AS self-hosted\nCOPY --from=frontend-build .* \.\/frontend/)
  expect(dockerfile.trim().endsWith('FROM api AS server')).toBe(true)
  const workflow = readFileSync(
    new URL('../../.github/workflows/images.yml', import.meta.url),
    'utf8',
  )
  expect(workflow).toContain('target: ${{ matrix.target }}')
  expect(workflow).toMatch(/component: server\s+target: self-hosted/)
})

it('serves the portable app and keeps the API responses on the same server', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kiln-frontend-'))
  try {
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'index.html'), '<html>Kiln</html>')
    writeFileSync(join(root, 'assets/app-123.js'), 'console.log("Kiln")')
    writeFileSync(join(root, 'sw.js'), '/* worker */')
    const api = new Hono().get('/flags', c => c.json({ flags: [] }))
    const app = withFrontend(api, root, 'https://kiln.example.test')

    const page = await app.request('/')
    expect(page.status).toBe(200)
    expect(await page.text()).toBe('<html>Kiln</html>')
    expect(page.headers.get('content-security-policy')).toContain(
      "connect-src 'self' https://api.github.com wss://kiln.example.test",
    )
    expect(page.headers.get('cache-control')).toBe('no-cache')
    const asset = await app.request('/assets/app-123.js')
    expect(asset.headers.get('content-type')).toContain('javascript')
    expect(asset.headers.get('cache-control')).toContain('immutable')
    expect((await app.request('/sw.js')).headers.get('cache-control')).toBe('no-cache')
    expect((await app.request('/assets/missing.js')).status).toBe(404)

    const flags = await app.request('/flags')
    expect(await flags.json()).toEqual({ flags: [] })
    expect(flags.headers.get('content-security-policy')).toBeNull()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
