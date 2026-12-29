import { describe, expect, it } from 'vitest'
import {
  basePath,
  contentSecurityPolicy,
  pwaHead,
  shellFiles,
  shellVersion,
  webManifest,
} from '@kiln/web/build'

const directives = (policy: string) =>
  new Map(
    policy.split(';').map(part => {
      const [name, ...values] = part.trim().split(/\s+/)
      return [name!, values] as const
    }),
  )

describe('the policy of the PWA (NFR-4)', () => {
  it('allows scripts of the Kiln origin only, and connects only to GitHub and the server', () => {
    const policy = directives(contentSecurityPolicy('https://kiln-auth.ember-workbench.dev'))

    expect(policy.get('script-src')).toEqual(["'self'"])
    expect(policy.get('connect-src')).toEqual([
      'https://api.github.com',
      'https://kiln-auth.ember-workbench.dev',
    ])
    expect(policy.get('object-src')).toEqual(["'none'"])
    expect(policy.get('base-uri')).toEqual(["'self'"])
  })

  it('uses the origin of the server, with no path', () => {
    const policy = directives(contentSecurityPolicy('https://auth.acme.dev/kiln/'))

    expect(policy.get('connect-src')).toEqual(['https://api.github.com', 'https://auth.acme.dev'])
  })

  it('connects to the tracker server too, when the build sets it (Kiln Railway plan R1)', () => {
    const policy = directives(
      contentSecurityPolicy(
        'https://kiln-auth.ember-workbench.dev',
        'https://kiln-api.ember-workbench.dev/',
      ),
    )

    expect(policy.get('connect-src')).toEqual([
      'https://api.github.com',
      'https://kiln-auth.ember-workbench.dev',
      'https://kiln-api.ember-workbench.dev',
      'wss://kiln-api.ember-workbench.dev',
    ])
  })

  // A browser does not read an https source as a wss source: with no wss source, the team room of
  // the tracker cannot open, and each edit of an issue waits for ever.
  it('lets the page open the WebSocket of the team room on the tracker server', () => {
    const policy = directives(
      contentSecurityPolicy('https://auth.acme.dev', 'https://kiln.acme.dev:8443/tracker'),
    )

    expect(policy.get('connect-src')).toContain('wss://kiln.acme.dev:8443')
    expect(policy.get('connect-src')).not.toContain('wss://auth.acme.dev')
  })

  it('lists one origin once, and no tracker server when the build sets none', () => {
    const auth = 'https://kiln.acme.dev'

    expect(directives(contentSecurityPolicy(auth, `${auth}/tracker`)).get('connect-src')).toEqual([
      'https://api.github.com',
      auth,
      'wss://kiln.acme.dev',
    ])
    expect(directives(contentSecurityPolicy(auth, null)).get('connect-src')).toEqual([
      'https://api.github.com',
      auth,
    ])
  })

  it('connects to the OTel Collector of Benchdog Observe too, when the build sets it', () => {
    const policy = directives(
      contentSecurityPolicy(
        'https://kiln-auth.ember-workbench.dev',
        'https://kiln-api.ember-workbench.dev',
        'https://otel.ember-workbench.dev/',
      ),
    )

    expect(policy.get('connect-src')).toEqual([
      'https://api.github.com',
      'https://kiln-auth.ember-workbench.dev',
      'https://kiln-api.ember-workbench.dev',
      'wss://kiln-api.ember-workbench.dev',
      'https://otel.ember-workbench.dev',
    ])
  })

  it('refuses a Collector with no TLS', () => {
    expect(() =>
      contentSecurityPolicy(
        'https://kiln-auth.ember-workbench.dev',
        null,
        'http://otel.ember-workbench.dev',
      ),
    ).toThrow(/https/)
  })

  it('refuses a tracker server with no TLS', () => {
    expect(() =>
      contentSecurityPolicy('https://kiln-auth.ember-workbench.dev', 'http://kiln-api.example'),
    ).toThrow(/https/)
  })
})

describe('the shell of the PWA (FR-4, NFR-8)', () => {
  const built = [
    'index.html',
    'assets/app-3f2a.js',
    'assets/app-3f2a.js.map',
    'assets/vendor-91bc.css',
    'manifest.webmanifest',
    'icons/icon-192.png',
    'sw.js',
    'docs/index.html',
    'docs/prd/2026-12-04-kiln-plan/index.html',
    'tests/index.html',
    'testem.js',
  ]

  it('is the page, the assets, the manifest and the icons, and never /docs/', () => {
    expect(shellFiles(built)).toEqual([
      '/',
      '/assets/app-3f2a.js',
      '/assets/vendor-91bc.css',
      '/icons/icon-192.png',
      '/manifest.webmanifest',
    ])
  })

  it('lists each file once', () => {
    expect(shellFiles(['index.html', 'assets/app-3f2a.js', 'index.html'])).toEqual([
      '/',
      '/assets/app-3f2a.js',
    ])
  })

  it('has a version that changes when a file of the shell changes', () => {
    const version = shellVersion(shellFiles(built))

    expect(version).toMatch(/^[0-9a-z]+$/)
    expect(shellVersion(shellFiles(built))).toBe(version)
    expect(shellVersion(shellFiles(built.map(f => f.replace('3f2a', '77d0'))))).not.toBe(version)
  })

  // The loading state (work item 5): the static shell of board Loading A is inline in the page, so
  // a change of the page alone must give a new version, or the old shell stays in the cache.
  it('has a version that changes when the page changes, also with the same files', () => {
    const files = shellFiles(built)
    const version = shellVersion(files, '<div id="kiln-boot">A</div>')

    expect(shellVersion(files, '<div id="kiln-boot">A</div>')).toBe(version)
    expect(shellVersion(files, '<div id="kiln-boot">B</div>')).not.toBe(version)
    expect(shellVersion(files, '<div id="kiln-boot">A</div>')).not.toBe(shellVersion(files))
  })

  it('has a manifest that installs at the root, as a standalone app', () => {
    const manifest = webManifest()

    expect(manifest).toMatchObject({
      name: 'Kiln',
      short_name: 'Kiln',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    })
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(['192x192', '512x512', '512x512'])
  })

  it('puts the policy, the manifest and the icon of iOS into the head of the page', () => {
    const head = pwaHead('https://kiln-auth.ember-workbench.dev')

    expect(head).toContain('<meta http-equiv="Content-Security-Policy" content="')
    expect(head).toContain('<link rel="manifest" href="/manifest.webmanifest">')
    expect(head).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">')
  })

  it('puts the tracker server into the policy of the head', () => {
    const head = pwaHead(
      'https://kiln-auth.ember-workbench.dev',
      '/kiln/app/',
      'https://kiln-api.ember-workbench.dev',
    )

    expect(head).toMatch(
      /connect-src https:\/\/api\.github\.com https:\/\/kiln-auth\.ember-workbench\.dev https:\/\/kiln-api\.ember-workbench\.dev wss:\/\/kiln-api\.ember-workbench\.dev;/,
    )
  })
})

describe('the Collector in the head of the page', () => {
  it('puts the Collector into the policy of the head', () => {
    const head = pwaHead(
      'https://kiln-auth.ember-workbench.dev',
      '/kiln/app/',
      'https://kiln-api.ember-workbench.dev',
      'https://otel.ember-workbench.dev',
    )

    expect(head).toMatch(/ https:\/\/otel\.ember-workbench\.dev;/)
  })
})

describe('the base path of the PWA (FR-4)', () => {
  it('is the root when no base is set', () => {
    expect(basePath(undefined)).toBe('/')
    expect(basePath('')).toBe('/')
  })

  it('always ends with a slash', () => {
    expect(basePath('/kiln/')).toBe('/kiln/')
    expect(basePath('/kiln')).toBe('/kiln/')
  })

  it('refuses a base that is not a path of the site', () => {
    expect(() => basePath('kiln/')).toThrow('KILN_BASE must start with /, not kiln/')
    expect(() => basePath('https://ember-workbench.dev/kiln/')).toThrow(
      'KILN_BASE must start with /',
    )
    expect(() => basePath('//evil.example/')).toThrow('KILN_BASE must start with /')
  })

  it('puts the shell under the base, and never its /docs/ or its /guide/', () => {
    const built = [
      'index.html',
      'assets/app-3f2a.js',
      'icons/icon-192.png',
      'docs/index.html',
      'guide/index.html',
      'guide/assets/app-91bc.js',
      'guide/logo.svg',
    ]

    expect(shellFiles(built, '/kiln/')).toEqual([
      '/kiln/',
      '/kiln/assets/app-3f2a.js',
      '/kiln/icons/icon-192.png',
    ])
  })

  it('installs the app at the base, with the icons under it', () => {
    const manifest = webManifest('/kiln/')

    expect(manifest.start_url).toBe('/kiln/')
    expect(manifest.scope).toBe('/kiln/')
    expect(manifest.icons.map(icon => icon.src)).toEqual([
      '/kiln/icons/icon-192.png',
      '/kiln/icons/icon-512.png',
      '/kiln/icons/icon-maskable-512.png',
    ])
  })

  it('links the manifest and the icon of iOS under the base', () => {
    const head = pwaHead('https://kiln-auth.ember-workbench.dev', '/kiln/')

    expect(head).toContain('<link rel="manifest" href="/kiln/manifest.webmanifest">')
    expect(head).toContain('<link rel="apple-touch-icon" href="/kiln/icons/apple-touch-icon.png">')
  })
})
