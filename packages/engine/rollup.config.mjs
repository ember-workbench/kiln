// Builds the engine from the source of the app (app/app) and of the private packages: there is one
// copy of the code. The engine has the controllers, routes, services and templates of the app. It
// does not have what a host app gives: the page (index.html), the sign-in, the color scheme, the
// service worker, the RUM and the service `kiln-host`.
import { existsSync, globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { babel } from '@rollup/plugin-babel'
import { Addon } from '@embroider/addon-dev/rollup'
import { scoped, withoutSchemes } from './scoped.mjs'
import { LEFT_OUT } from './left-out.mjs'

const APP = resolve(import.meta.dirname, '../../app/app')
const SRC = resolve(import.meta.dirname, 'src')
const MODULES = '\0kiln:modules'
const FORMS = '@ember-formwright/ember/theme.css'
const WORKER = resolve(APP, '../workers/stick.ts')

const addon = new Addon({ srcDir: 'src', destDir: 'dist' })
const require = createRequire(join(APP, 'app.ts'))
const read = file => readFileSync(file, 'utf8')

/** The file of an import with or without its extension, or of a folder. */
const fileOf = path =>
  [path, `${path}.ts`, `${path}.gts`, `${path}/index.ts`, `${path}/index.gts`].find(
    file => /\.\w+$/.test(file) && existsSync(file),
  )

const app = {
  name: 'kiln:app',
  buildStart() {
    this.emitFile({ type: 'chunk', id: WORKER, fileName: 'stick.js' })
  },
  resolveId(id, importer) {
    if (id === 'kiln:modules') return MODULES
    // It has rules for the full page, so styles() has it.
    if (id === FORMS) return { id: '\0kiln:forms', moduleSideEffects: false }
    if (id === './kiln.css') return { id, external: true }
    if (id === 'kiln/config/environment') return join(SRC, 'config.js')
    if (id.startsWith('kiln/')) return fileOf(join(APP, id.slice('kiln/'.length)))
    // The private packages are in the engine: npm does not have them.
    if (id.startsWith('@kiln/')) return createRequire(importer).resolve(id)
    if (id.startsWith('.') && importer?.startsWith(APP)) return fileOf(join(dirname(importer), id))
    return null
  },
  load(id) {
    if (id === '\0kiln:forms') return ''
    return id === MODULES ? moduleMap() : null
  },
  transform(code, id) {
    if (id !== join(APP, 'services/stick-range.ts')) return null
    const name = "'../../workers/stick.ts'"
    if (!code.includes(name)) throw new Error(`The worker of the stick is not ${name}.`)
    return { code: code.replace(name, "'./stick.js'"), map: null }
  },
  async generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'kiln.css', source: await styles() })
    // It has only types and no import, so it is also a declaration file.
    const types = read(resolve(APP, '../../packages/host/src/host-app.ts'))
    this.emitFile({ type: 'asset', fileName: 'host.d.ts', source: types })
  },
}

/**
 * The private packages also have code for the desktop app, the PWA and the tests, and its imports
 * are not dependencies of the engine. The build drops that code. An import that stays is an error
 * here, not in the build of a host.
 */
const others = new Set()
const unused = {
  name: 'kiln:unused',
  resolveId(id, importer) {
    if (!importer || /^[./\0]/.test(id)) return null
    others.add(id)
    return { id, external: true, moduleSideEffects: false }
  },
  generateBundle(_options, bundle) {
    for (const { fileName, imports = [], dynamicImports = [] } of Object.values(bundle))
      for (const id of [...imports, ...dynamicImports])
        if (others.has(id)) this.error(`${fileName} imports ${id}, which is not a dependency.`)
  },
}

const STYLES = ['app', 'loading', 'phone']
/** Joinery has the same rule now, so a host does not need it. */
const NO_STYLES = ['cursor']

/** The styles of the app, on the root of the engine. */
async function styles() {
  const names = globSync('*.css', { cwd: join(APP, 'styles') }).map(file => file.slice(0, -4))
  const unknown = names.filter(name => !STYLES.includes(name) && !NO_STYLES.includes(name))
  if (unknown.length) throw new Error(`Add to rollup.config.mjs the styles ${unknown}.`)
  const own = STYLES.map(name => read(join(APP, `styles/${name}.css`)))
  const theme = read(require.resolve('@ember-joinery/ember/themes/zinc.css'))
  // The app loads the theme of the forms last.
  const forms = withoutSchemes(read(require.resolve(FORMS)))
  const app = await scoped([tokens(), theme, ...own, forms].join('\n'))
  return ownFonts([read(join(APP, 'fonts.css')), read(join(SRC, 'host.css')), app].join('\n'))
}

/** An `@font-face` rule is for the full page, so the fonts of Kiln have names of their own. */
function ownFonts(css) {
  const names = /(?<=font-family: |--font-sans: )Inter\b|(?<=[:,] )'JetBrains Mono'/g
  return css.replace(names, name => `'Kiln ${name.replaceAll("'", '')}'`)
}

/**
 * The tokens of Joinery. Joinery makes tokens from tokens (`--radius-md` from `--radius`) at
 * `:root`, where they have the values of the host. So the engine has these rules too.
 */
function tokens() {
  const joinery = read(require.resolve('@ember-joinery/ember/joinery.css'))
  const derived = [...joinery.matchAll(/^ {2}:where\((?::root|\.dark)\) \{\n[\s\S]*?^ {2}\}/gm)]
  if (derived.length < 2)
    throw new Error('The tokens of Joinery have a new form. Change tokens() in rollup.config.mjs.')
  const base = read(require.resolve('@ember-joinery/ember/tokens.css'))
  return `${base}\n@layer joinery {\n${derived.map(([block]) => block).join('\n')}\n}\n`
}

/** The modules of the resolver of the engine, by their path. A file of `src` wins. */
function moduleMap() {
  const files = new Map()
  for (const folder of [APP, SRC])
    for (const file of globSync('{controllers,routes,services,templates}/**/*.{js,gjs,ts,gts}', {
      cwd: folder,
    }))
      files.set(file.replace(/\.\w+$/, ''), join(folder, file))
  for (const name of LEFT_OUT)
    for (const type of ['routes', 'templates']) files.delete(`${type}/${name}`)
  files.delete('services/observe')
  const entries = [...files].sort()
  return [
    ...entries.map(([, file], i) => `import * as m${i} from ${JSON.stringify(file)}`),
    `export default { ${entries.map(([name], i) => `'./${name}': m${i}`).join(', ')} }`,
  ].join('\n')
}

export default {
  onwarn(warning) {
    throw new Error(warning.message)
  },
  // The recorded answers of the tests and of the demo have no side effect, so they are not in it.
  treeshake: { moduleSideEffects: id => !/-fixtures\.ts$/.test(id) },
  output: addon.output(),
  plugins: [
    app,
    addon.publicEntrypoints(['engine.js', 'routes.js']),
    addon.dependencies(),
    unused,
    babel({
      extensions: ['.js', '.gjs', '.ts', '.gts'],
      babelHelpers: 'bundled',
      configFile: resolve(import.meta.dirname, 'babel.config.json'),
    }),
    addon.gjs(),
    addon.clean(),
  ],
}
