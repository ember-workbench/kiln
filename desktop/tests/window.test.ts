import { describe, expect, it } from 'vitest'
import { allowPermission, allowNavigation, externalUrl, windowOptions } from '../src/window.ts'

describe('the window of the desktop app (NFR-1)', () => {
  it('has context isolation and the sandbox, and no Node.js in the page', () => {
    const { webPreferences } = windowOptions('/opt/kiln/preload.cjs', 'linux')

    expect(webPreferences).toEqual({
      preload: '/opt/kiln/preload.cjs',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      spellcheck: false,
    })
  })

  it('hides the title bar, and keeps the controls of the system for the Joinery TitleBar', () => {
    expect(windowOptions('/p.cjs', 'darwin')).toMatchObject({ titleBarStyle: 'hidden' })
    expect(windowOptions('/p.cjs', 'darwin')).not.toHaveProperty('titleBarOverlay')
    expect(windowOptions('/p.cjs', 'win32')).toMatchObject({
      titleBarStyle: 'hidden',
      titleBarOverlay: { height: 52 },
    })
  })

  it('paints the controls of the system on the dark Workbench bar, over the warm canvas (FR-20)', () => {
    expect(windowOptions('/p.cjs', 'darwin')).toMatchObject({ backgroundColor: '#f6f4f1' })
    expect(windowOptions('/p.cjs', 'win32')).toMatchObject({
      backgroundColor: '#f6f4f1',
      titleBarOverlay: { color: '#0b0b14', symbolColor: '#f8fafc' },
    })
  })
})

describe('navigation and new windows (NFR-1)', () => {
  it('the page moves only inside the app', () => {
    expect(allowNavigation('kiln://app/index.html#/stacks?view=cards')).toBe(true)
    expect(allowNavigation('https://github.com/ember-workbench/kiln')).toBe(false)
    expect(allowNavigation('kiln://other/index.html')).toBe(false)
    expect(allowNavigation('file:///etc/passwd')).toBe(false)
  })

  it('a link to github.com opens in the browser of the system, and no other link does', () => {
    expect(externalUrl('https://github.com/ember-workbench/kiln/pull/12')).toBe(
      'https://github.com/ember-workbench/kiln/pull/12',
    )
    expect(externalUrl('http://github.com/joegaudet')).toBeNull()
    expect(externalUrl('https://github.com.evil.example/x')).toBeNull()
    expect(externalUrl('https://evil.example/github.com')).toBeNull()
    expect(externalUrl('file:///Applications/Calculator.app')).toBeNull()
    expect(externalUrl('not a url')).toBeNull()
  })
})

describe('the permissions of the page (checklist item 5)', () => {
  it('allows only the write to the clipboard, and only from the app', () => {
    expect(allowPermission('clipboard-sanitized-write', 'kiln://app/index.html')).toBe(true)
    expect(allowPermission('clipboard-read', 'kiln://app/index.html')).toBe(false)
    expect(allowPermission('notifications', 'kiln://app/index.html')).toBe(false)
    expect(allowPermission('clipboard-sanitized-write', 'https://github.com/')).toBe(false)
    expect(allowPermission('clipboard-sanitized-write', '')).toBe(false)
  })
})
