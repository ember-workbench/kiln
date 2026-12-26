import { describe, expect, it } from 'vitest'
import { appFile, contentType, DESKTOP_POLICY } from '../src/protocol.ts'

const ROOT = '/opt/kiln/app'

describe('kiln://app serves the files of the Ember app, and no other file (NFR-1)', () => {
  it('maps a URL of the app to a file of the build', () => {
    expect(appFile('kiln://app/index.html', ROOT)).toBe('/opt/kiln/app/index.html')
    expect(appFile('kiln://app/', ROOT)).toBe('/opt/kiln/app/index.html')
    expect(appFile('kiln://app/assets/main-DQi3slVt.js?v=1', ROOT)).toBe(
      '/opt/kiln/app/assets/main-DQi3slVt.js',
    )
  })

  it('serves no file outside the build', () => {
    // The URL parser removes the dot segments, so this path stays in the build.
    expect(appFile('kiln://app/%2e%2e/%2e%2e/etc/passwd', ROOT)).toBe('/opt/kiln/app/etc/passwd')
    // An encoded slash is decoded after the parser: the check refuses the path.
    expect(appFile('kiln://app/..%2f..%2fetc%2fpasswd', ROOT)).toBeNull()
    expect(appFile('kiln://other/index.html', ROOT)).toBeNull()
    expect(appFile('https://app/index.html', ROOT)).toBeNull()
    expect(appFile('kiln://app/..%2fapp-two/x.js', ROOT)).toBeNull()
    expect(appFile('kiln://app/..%2f', ROOT)).toBeNull()
    expect(appFile('kiln://app/.%2f', ROOT)).toBeNull()
    expect(appFile('kiln://app/%zz', ROOT)).toBeNull()
    expect(appFile('not a url', ROOT)).toBeNull()
  })

  it('serves a file with a name that starts with two dots', () => {
    expect(appFile('kiln://app/..a/x.js', ROOT)).toBe('/opt/kiln/app/..a/x.js')
  })

  it('gives the type of each file of the build', () => {
    expect(contentType('/a/index.html')).toBe('text/html; charset=utf-8')
    expect(contentType('/a/main.js')).toBe('text/javascript; charset=utf-8')
    expect(contentType('/a/main.css')).toBe('text/css; charset=utf-8')
    expect(contentType('/a/icon.png')).toBe('image/png')
    expect(contentType('/a/font.woff2')).toBe('font/woff2')
    expect(contentType('/a/unknown.bin')).toBe('application/octet-stream')
  })

  it('has a policy that connects to nothing: each call goes through the main process', () => {
    const policy = new Map(
      DESKTOP_POLICY.split(';').map(part => {
        const [name, ...values] = part.trim().split(/\s+/)
        return [name!, values.join(' ')] as const
      }),
    )
    expect(policy.get('script-src')).toBe("'self'")
    expect(policy.get('connect-src')).toBe("'none'")
    expect(policy.get('object-src')).toBe("'none'")
  })
})
