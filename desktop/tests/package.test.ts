// The package of the desktop app (ADR-0007): the electron-builder config in the `build` key of
// desktop/package.json, and the version that it takes from that file.
// https://www.electron.build/configuration
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { appDir } from '../src/app.ts'

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const desktop = json('../package.json')
const app = json('../../app/package.json')
const engine = json('../../packages/engine/package.json')
const changesets = json('../../.changeset/config.json')
const build = desktop.build

describe('the package of the desktop app (ADR-0007)', () => {
  it('has the app ID and the product name of Kiln', () => {
    expect(build.appId).toBe('dev.ember-workbench.kiln')
    expect(build.productName).toBe('Kiln')
  })

  it('puts the app in an asar archive, and writes to out/, not to the dist/ of esbuild', () => {
    expect(build.asar).toBe(true)
    expect(build.directories.output).toBe('out')
  })

  it('ships only the bundles of esbuild and the Ember build, with no source map', () => {
    expect(build.files).toEqual([
      'dist/*.cjs',
      { from: '../app/dist', to: 'web', filter: ['**/*', '!**/*.map'] },
    ])
  })

  it('has no runtime dependency, because esbuild bundles each one into the main process', () => {
    expect(desktop.dependencies).toBeUndefined()
    expect(build.npmRebuild).toBe(false)
  })

  it('makes a dmg and a zip for Apple silicon, signed ad hoc until the Apple account exists', () => {
    expect(build.mac.target).toEqual([
      { target: 'dmg', arch: ['arm64'] },
      { target: 'zip', arch: ['arm64'] },
    ])
    expect(build.mac.identity).toBe('-')
    expect(build.mac.hardenedRuntime).toBe(false)
  })

  it('writes the update files for GitHub Releases, and the release uploads them', () => {
    expect(build.publish).toEqual({ provider: 'github', owner: 'joegaudet', repo: 'kiln' })
    expect(build.artifactName).toBe('${productName}-${version}-${arch}.${ext}')
  })

  it('has one product version: the desktop and the engine move with the app', () => {
    expect(desktop.version).toBe(app.version)
    expect(engine.version).toBe(app.version)
    expect(changesets.fixed).toContainEqual(['kiln', '@kiln/desktop', '@kiln-ts/engine'])
    expect(changesets.privatePackages).toEqual({ version: true, tag: false })
  })
})

describe('the folder of the Ember build (ADR-0007)', () => {
  it('is app/dist of the repo in a build that is not packaged', () => {
    expect(appDir('/repo/desktop/dist', false)).toBe('/repo/app/dist')
  })

  it('is web/ in the asar archive of a packaged app', () => {
    expect(appDir('/Kiln.app/Contents/Resources/app.asar/dist', true)).toBe(
      '/Kiln.app/Contents/Resources/app.asar/web',
    )
  })
})
