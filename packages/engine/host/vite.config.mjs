import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { classicEmberSupport, ember, extensions } from '@embroider/vite'
import { babel } from '@rollup/plugin-babel'
import { defineConfig } from 'vite'

const APP = join(import.meta.dirname, '../../../app/app')

/** The data of the host is the demo of the app, which imports `kiln/…` with no extension. */
const demoData = {
  name: 'engine-host:demo',
  enforce: 'pre',
  resolveId(id) {
    if (!id.startsWith('kiln/')) return null
    const path = join(APP, id.slice('kiln/'.length))
    return [path, `${path}.ts`].find(existsSync)
  },
}

const plugins = () => [demoData, ember(), babel({ babelHelpers: 'runtime', extensions })]

export default defineConfig({
  plugins: [classicEmberSupport(), ...plugins()],
  worker: { format: 'es', plugins },
})
