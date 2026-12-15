// node shots.mjs <kiln repo> <out dir> [demo|boards|all] [filter]
// Screenshots each demo screen (1440 and 2560) and each board of the canvas (1440).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [repo, out, what = 'all', filter = ''] = process.argv.slice(2)
const { chromium, serve } = await import(pathToFileURL(join(repo, 'scripts/perf.mjs')))
const { routesOf } = await import(pathToFileURL(join(repo, 'scripts/demo-screens.mjs')))
const CANVAS = new URL('./canvas/', import.meta.url).pathname.replace(/\/$/, '')
mkdirSync(out, { recursive: true })
const slug = s => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
const browser = await chromium().launch({ channel: 'chrome' })
const page = await browser.newPage()
page.on('pageerror', e => console.log('pageerror', e.message))

if (what !== 'boards') {
  const { server, origin } = await serve(join(repo, 'dist-site'))
  for (const r of routesOf()) {
    if (filter && !r.name.includes(filter)) continue
    for (const width of [1440, 2560]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('about:blank')
      await page.goto(`${origin}/demo/#${r.route}`)
      await page.waitForSelector('[data-test-kiln-main]', { timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(800)
      await page.screenshot({ path: join(out, `demo-${slug(r.name)}-${width}.png`) })
    }
  }
  server.close()
}
if (what !== 'demo') {
  const { server, origin } = await serve(CANVAS)
  const boards = [
    ['Main', ''], ['Main-commits', 'board=Main&startTab=commits'], ['Main-checks', 'board=Main&startTab=checks'],
    ['Main-files', 'board=Main&startTab=files'], ['Stacks', ''], ['GraphA', ''], ['GraphB', ''], ['GraphC', ''], ['Issues', ''], ['Stick', ''],
    ['Operate', ''], ['Branding', ''], ['Connections', ''], ['AcmeExample', ''], ['NorthwindExample', ''],
  ]
  for (const [name, query] of boards) {
    if (filter && !name.includes(filter)) continue
    for (const width of [1440, 2560]) {
      await page.setViewportSize({ width, height: name === 'Main' || name === 'Stacks' || name.startsWith('Graph') ? 900 : 1000 })
      await page.goto(`${origin}/render.html?${query || `board=${name}`}`, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('body[data-ready]', { timeout: 10000 }).catch(() => console.log('not ready', name))
      await page.waitForTimeout(800)
      await page.screenshot({ path: join(out, `board-${name}-${width}.png`) })
    }
  }
  server.close()
}
await browser.close()
