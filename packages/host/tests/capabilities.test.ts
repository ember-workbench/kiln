import { describe, expect, it } from 'vitest'
import { DESKTOP, opensUrl, PWA, unavailableNote } from '@kiln/host'

describe('the capabilities of each build (FR-1)', () => {
  it('the PWA has no restack, no Claude panel, no MCP endpoint and no job log, and shows documents in srcdoc', () => {
    expect(PWA).toEqual({
      build: 'pwa',
      accounts: 'app',
      restack: false,
      claude: false,
      mcp: false,
      // The log endpoint answers 302 to another host, and connect-src of the PWA refuses it.
      jobLogs: false,
      documents: 'srcdoc',
      // Kiln plan WI-6 (the merge box) is not built: Merge opens the merge box of GitHub.
      merge: false,
      whereItWorks: 'the Kiln desktop app',
    })
  })

  it('no build merges in the app yet: only the demo store does (Kiln plan WI-6)', () => {
    expect(DESKTOP.merge).toBe(false)
  })

  it('the desktop app has each of them, and the gh accounts', () => {
    expect(DESKTOP).toMatchObject({
      build: 'desktop',
      accounts: 'gh',
      restack: true,
      claude: true,
      mcp: true,
      jobLogs: true,
      documents: 'kiln-doc',
    })
  })

  it('the place of a feature says where it works, when the host does not have it', () => {
    expect(unavailableNote('claude', PWA)).toBe('The Claude panel works in the Kiln desktop app')
    expect(unavailableNote('restack', PWA)).toBe('Restack works in the Kiln desktop app')
    expect(unavailableNote('claude', DESKTOP)).toBeNull()
  })
})

describe('opensUrl: the links that a build opens in a browser', () => {
  it('opens only https links to github.com on the desktop (NFR-1, item 15)', () => {
    expect(opensUrl(DESKTOP, 'https://github.com/joegaudet/kiln/pull/3')).toBe(true)
    expect(opensUrl(DESKTOP, 'https://linear.app/workbench/issue/LAT-42')).toBe(false)
    expect(opensUrl(DESKTOP, 'https://claude.ai/artifact/LatticePlan#WI-8')).toBe(false)
    expect(opensUrl(DESKTOP, 'http://github.com/x')).toBe(false)
    expect(opensUrl(DESKTOP, 'not a url')).toBe(false)
  })

  it('opens each https link in the PWA, in a new tab', () => {
    expect(opensUrl(PWA, 'https://linear.app/workbench/issue/LAT-42')).toBe(true)
    expect(opensUrl(PWA, 'http://example.com')).toBe(false)
    expect(opensUrl(PWA, 'javascript:alert(1)')).toBe(false)
  })
})
