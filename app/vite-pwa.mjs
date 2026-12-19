// The PWA build (FR-4, NFR-4, NFR-8). In a production build only, it puts the policy, the
// manifest link and the icons into index.html, writes manifest.webmanifest, and writes sw.js
// with the list of the shell files. kiln-shell.json has the same list, for
// scripts/check-pwa.mjs. Each path is under the base of the site (KILN_BASE). The test build
// (--mode development) gets none of these: the policy would block the test runner.
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { basePath, pwaHead, shellFiles, shellVersion, webManifest } from '@kiln/web/build'
import environment from './config/environment.js'

const HOSTED_SERVER = 'https://kiln-auth.ember-workbench.dev'
const PUBLIC = fileURLToPath(new URL('./public', import.meta.url))
const SW_ENTRY = fileURLToPath(
  import.meta.resolve('@kiln/web/build').replace(/build\.ts$/, 'sw-entry.ts'),
)

function filesIn(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesIn(path) : [relative(PUBLIC, path)]
  })
}

export function kilnPwa({
  server = process.env.KILN_SERVER ?? HOSTED_SERVER,
  base = basePath(process.env.KILN_BASE),
  // The tracker server (config/environment.js reads the same key). The policy must allow it.
  trackerServer = process.env.KILN_TRACKER_SERVER || null,
} = {}) {
  let production = false
  let csp = 'meta'
  return {
    name: 'kiln-pwa',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      production = config.mode === 'production'
      csp = environment(config.mode).cspDelivery
      if (csp !== 'meta' && csp !== 'header') throw new Error('CSP delivery must be meta or header')
    },
    transformIndexHtml(html, context) {
      if (!production || !context.filename.endsWith('/app/index.html')) return html
      return html.replace(
        /(<meta charset="utf-8"\s*\/?>)/i,
        `$1\n${pwaHead(server, base, trackerServer, csp)}`,
      )
    },
    async generateBundle(_options, bundle) {
      if (!production) return
      const manifest = 'manifest.webmanifest'
      this.emitFile({
        type: 'asset',
        fileName: manifest,
        source: JSON.stringify(webManifest(base), null, 2),
      })
      const shell = shellFiles(
        [...Object.keys(bundle), ...filesIn(PUBLIC), manifest, 'index.html'],
        base,
      )
      // The text of the page: its static shell (board Loading A) is part of the version.
      const page = Object.values(bundle).find(
        file => file.type === 'asset' && file.fileName === 'index.html',
      )
      const version = shellVersion(shell, page === undefined ? '' : String(page.source))
      const worker = await build({
        entryPoints: [SW_ENTRY],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2022',
        minify: true,
        define: {
          __KILN_SHELL__: JSON.stringify(shell),
          __KILN_VERSION__: JSON.stringify(version),
        },
      })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker.outputFiles[0].text })
      this.emitFile({
        type: 'asset',
        fileName: 'kiln-shell.json',
        source: JSON.stringify({ version, shell }, null, 2),
      })
    },
  }
}
