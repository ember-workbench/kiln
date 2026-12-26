import { defineConfig } from 'vite'
import { extensions, classicEmberSupport, ember } from '@embroider/vite'
import { babel } from '@rollup/plugin-babel'
import { jig } from '@jig-ts/vite'
import { basePath } from '@kiln/web/build'
import { isDemoBuild, kilnDemo } from './vite-demo.mjs'
import { kilnPwa } from './vite-pwa.mjs'

export default defineConfig({
  // The path of the site: `/kiln/` on GitHub Pages (pages.yml sets KILN_BASE), else `/`. The
  // rootURL of config/environment.js uses the same variable.
  // https://vite.dev/config/shared-options.html#base
  base: basePath(process.env.KILN_BASE),
  // Joinery and Lattice have no `sideEffects` field, so Rollup kept each module of them in the entry (NFR-1, DEC-6).
  build: {
    rollupOptions: {
      treeshake: {
        moduleSideEffects: id =>
          !/node_modules\/.*@ember-(joinery|lattice)\/.*\.(js|ts|gts)$/.test(id),
      },
    },
  },
  plugins: [
    // The stories page: `pnpm start` serves it at /jig/, `pnpm build:jig` builds it to dist-jig.
    jig(),
    // The demo of the site: `pnpm build:demo` builds it to dist-demo. Before the Ember plugins,
    // because it sets the working folder of Embroider.
    kilnDemo(),
    classicEmberSupport(),
    ember(),
    babel({ babelHelpers: 'runtime', extensions }),
    // The stories build and the demo are not the PWA: they get no manifest and no service worker.
    !process.env.JIG_BUILD && !isDemoBuild() && kilnPwa(),
  ],
})
