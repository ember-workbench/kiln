import { fileURLToPath } from 'node:url'
import { transform } from 'esbuild'
import { defineConfig } from 'vitest/config'

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// Vitest runs the unit tests of the plain TypeScript code: `packages/*/tests`, `worker/tests`
// and `server/tests`. A test imports the source of a package by its name. No test calls the
// network: a GitHub test uses a recorded answer and the `fetch` option (CLAUDE.md).
export default defineConfig({
  plugins: [
    {
      // Vite 8 leaves TC39 decorators in place, and Node cannot parse them. A file with a
      // decorator (a Switchyard machine) goes through esbuild first, as in the Switchyard repo.
      name: 'lower-decorators',
      enforce: 'pre',
      async transform(code, id) {
        if (!id.endsWith('.ts') || !/^\s*@\w/m.test(code)) return null
        const out = await transform(code, {
          loader: 'ts',
          target: 'es2022',
          sourcefile: id,
          sourcemap: true,
        })
        return { code: out.code, map: out.map }
      },
    },
  ],
  resolve: {
    alias: [
      { find: /^@kiln\/([a-z-]+)$/, replacement: source('./packages/$1/src/index.ts') },
      { find: /^@kiln\/([a-z-]+)\/([a-z-]+)$/, replacement: source('./packages/$1/src/$2.ts') },
    ],
  },
  test: {
    include: [
      'packages/*/tests/**/*.test.ts',
      'worker/tests/**/*.test.ts',
      'server/tests/**/*.test.ts',
      'desktop/tests/**/*.test.ts',
    ],
  },
})
