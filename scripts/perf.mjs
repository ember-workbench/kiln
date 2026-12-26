#!/usr/bin/env node
// `node scripts/perf.mjs [--case <id>] [--runs 20] [--channel chrome | --executable <path>]`:
// the performance test of NFR-5, and of NFR-1 of the Tracker PRD (the story stick). Build the
// stories page first: `pnpm --filter kiln build:jig`.
//
// The script serves app/dist-jig on 127.0.0.1 and opens each perf story of
// app/app/stories/perf/ alone (the canvas of Jig) in Chromium, 20 times. The stories use
// recorded GitHub answers (FakeHost), so the script calls no network.
//
// - The time of a run starts at the performance mark `kiln-perf-start` of the story: the request
//   of the list, the open of the pull request when the list is there, or the draw of the stick
//   when its links are there. It stops at the first frame after the rows show, or after the
//   range of the stick shows. The report also gives the time from the request of the page.
// - The time of GitHub itself is not in the measure. Spike FW-1 measures the real answers.
// - A phone run has a viewport of 390 x 844 CSS px, the 4G profile of NFR-5 (9 Mbit/s, a round
//   trip of 170 ms) for the files of the page and for the FakeHost answers (`kiln-network=4g`),
//   and a CPU that is 4 times slower, as the mobile preset of Lighthouse:
//   https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md
// - The scroll moves the diff by 40 CSS px each frame for 2 seconds, and counts the frames.
//
// The limits are the 90th percentile of the times, and the 10th percentile of the frame rates.
// The start of the PWA from the home screen (the shell in 1.5 s) needs a real phone: see FW-7.
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { percentile } from './fw8.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The 4G profile of NFR-5, as `FOUR_G` of packages/host/src/network.ts. */
const FOUR_G = { mbps: 9, rttMs: 170 }
const MIN_FPS = 50
const SCROLL = { px: 40, ms: 2000 }

const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 }, mobile: false, slow: false },
  phone: { viewport: { width: 390, height: 844 }, mobile: true, slow: true },
}

const LIST = 'Kiln/Perf/Created, 100 pull requests'
const FRAME = 'Kiln/Perf/PR frame'
const FILES = 'Kiln/Perf/Files changed, 3,000 lines'
const DIFF_ROW = ['[data-test-kiln-diff-row]']
const STICK = 'Kiln/Perf/Story stick, 1,000 work items'

/** The cases of NFR-5 and of Tracker NFR-1. `done` lists the selectors that must all match on the screen. */
export const CASES = Object.freeze([
  {
    id: 'list',
    story: LIST,
    device: 'desktop',
    limitMs: 3000,
    scroll: false,
    done: ['[data-test-kiln-stack-list] [role="row"]'],
  },
  {
    id: 'frame',
    story: FRAME,
    device: 'desktop',
    limitMs: 2000,
    scroll: false,
    done: ['[data-test-kiln-pr-frame-title]', '.kiln-pr-panel'],
  },
  { id: 'files', story: FILES, device: 'desktop', limitMs: 1000, scroll: true, done: DIFF_ROW },
  { id: 'files-phone', story: FILES, device: 'phone', limitMs: 2000, scroll: true, done: DIFF_ROW },
  // Tracker NFR-1: the medians draw first, in 100 ms. The range of 2,000 runs comes from the Web
  // Worker in 1 s.
  {
    id: 'stick',
    story: STICK,
    device: 'desktop',
    limitMs: 100,
    scroll: false,
    done: ['[data-test-kiln-stick] [role="gridcell"][data-bar-id]'],
  },
  {
    id: 'stick-range',
    story: STICK,
    device: 'desktop',
    limitMs: 1000,
    scroll: false,
    done: ['[data-test-kiln-stick-stats][data-range="ready"]'],
  },
])

/** The address of one story alone, with the 4G answers on a phone. */
export function canvasUrl(origin, c) {
  const url = `${origin}/?jig-canvas&story=${encodeURIComponent(c.story)}`
  return DEVICES[c.device].slow ? `${url}&kiln-network=4g` : url
}

const whole = (name, value) => {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number, not ${value}`)
  const number = Number(value)
  if (number < 1) throw new Error(`--${name} must be 1 or more`)
  return number
}

export function readArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      case: { type: 'string', multiple: true },
      runs: { type: 'string', default: '20' },
      'phone-cpu': { type: 'string', default: '4' },
      channel: { type: 'string' },
      executable: { type: 'string' },
      dist: { type: 'string', default: join(ROOT, 'app', 'dist-jig') },
      out: { type: 'string' },
    },
  })
  const ids = values.case ?? CASES.map(c => c.id)
  const cases = ids.map(id => {
    const found = CASES.find(c => c.id === id)
    if (found === undefined)
      throw new Error(`No case ${id}. The cases: ${CASES.map(c => c.id).join(', ')}`)
    return found
  })
  return {
    cases,
    runs: whole('runs', values.runs),
    phoneCpu: whole('phone-cpu', values['phone-cpu']),
    channel: values.channel ?? null,
    executable: values.executable ?? null,
    dist: resolve(values.dist),
    out: values.out ?? null,
  }
}

/** The frame rate of a scroll from the times of its frames, and its longest frame. */
export function framesOf(times) {
  if (times.length < 2) return { fps: 0, longestMs: 0 }
  const gaps = times.slice(1).map((at, i) => at - times[i])
  const elapsed = times.at(-1) - times[0]
  return {
    fps: Math.round(((gaps.length * 1000) / elapsed) * 10) / 10,
    longestMs: Math.round(Math.max(...gaps)),
  }
}

const summary = times => ({
  n: times.length,
  p50: percentile(times, 50),
  p90: percentile(times, 90),
  max: Math.max(...times),
})

/**
 * The result of a case from its runs: `ms` from the mark of the story, `navMs` from the request
 * of the page, and `frames` of the scroll.
 */
export function judge(c, runs) {
  const time = summary(runs.map(run => Math.round(run.ms)))
  const load = summary(runs.map(run => Math.round(run.navMs)))
  let fps = null
  if (c.scroll) {
    const rates = runs.map(run => run.frames.fps)
    const p10 = percentile(rates, 10)
    fps = {
      n: rates.length,
      p10,
      min: Math.min(...rates),
      longestMs: Math.max(...runs.map(run => run.frames.longestMs)),
      pass: p10 >= MIN_FPS,
    }
  }
  return {
    id: c.id,
    story: c.story,
    device: c.device,
    limitMs: c.limitMs,
    time,
    load,
    fps,
    pass: time.p90 <= c.limitMs && (fps === null || fps.pass),
  }
}

/** A sentence for each limit that a case does not meet. */
export function findings(results) {
  return results.flatMap(result => [
    ...(result.time.p90 > result.limitMs
      ? [
          `${result.id} (${result.device}): the 90th percentile is ${result.time.p90} ms, over the limit of ${result.limitMs} ms.`,
        ]
      : []),
    ...(result.fps !== null && !result.fps.pass
      ? [
          `${result.id} (${result.device}): the scroll has ${result.fps.p10} frames each second at the 10th percentile, under ${MIN_FPS}.`,
        ]
      : []),
  ])
}

/** The file of the build for a request path, or null for a path out of the build. */
export function fileOf(dist, urlPath) {
  let path
  try {
    path = decodeURIComponent(new URL(urlPath, 'http://perf.invalid').pathname)
  } catch {
    return null
  }
  const file = resolve(dist, `.${path.endsWith('/') ? `${path}index.html` : path}`)
  return file === dist || file.startsWith(`${dist}${sep}`) ? file : null
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

export const typeOf = path => TYPES[extname(path)] ?? 'application/octet-stream'

/** Serves the build on 127.0.0.1, on a free port. */
export function serve(dist) {
  const server = createServer((req, res) => {
    const file = fileOf(dist, req.url ?? '/')
    if (file === null || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-type': typeOf(file), 'cache-control': 'no-store' })
    createReadStream(file).pipe(res)
  })
  return new Promise(done =>
    server.listen(0, '127.0.0.1', () =>
      done({ server, origin: `http://127.0.0.1:${server.address().port}` }),
    ),
  )
}

/** Watches each frame until all the selectors match, then keeps the time of the next frame. */
function watchRows(done) {
  // The page runs this function: its globals are the globals of the page.
  const { document, performance, requestAnimationFrame } = globalThis
  const result = {}
  globalThis.__kilnPerf = result
  const tick = () => {
    if (done.every(selector => document.querySelector(selector) !== null)) {
      requestAnimationFrame(() => {
        const mark = performance.getEntriesByName('kiln-perf-start').at(-1)
        result.navMs = performance.now()
        result.ms = mark === undefined ? null : result.navMs - mark.startTime
      })
      return
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Scrolls the diff by `px` each frame for `ms`, and gives the times of the frames. */
function scrollDiff({ px, ms }) {
  const { document, requestAnimationFrame } = globalThis
  const diff = document.querySelector('.kiln-diff')
  if (diff === null) throw new Error('The page has no diff')
  const times = []
  return new Promise(done => {
    const step = at => {
      times.push(at)
      if (at - times[0] >= ms) return done(times)
      diff.scrollTop += px
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
}

/**
 * The 4G profile and the slow CPU on a phone, by the Chrome DevTools Protocol. The rules API comes
 * first, and an older Chrome gets the method that it replaces:
 * https://chromedevtools.github.io/devtools-protocol/tot/Network/#method-emulateNetworkConditionsByRule
 * https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setCPUThrottlingRate
 */
async function slowDown(cdp, cpu) {
  const bytes = (FOUR_G.mbps * 1_000_000) / 8
  const conditions = { latency: FOUR_G.rttMs, downloadThroughput: bytes, uploadThroughput: bytes }
  await cdp.send('Network.enable')
  try {
    await cdp.send('Network.emulateNetworkConditionsByRule', {
      matchedNetworkConditions: [{ urlPattern: '', ...conditions }],
    })
  } catch {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...conditions })
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
}

async function runOnce(browser, origin, c, phoneCpu) {
  const device = DEVICES[c.device]
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.mobile ? 3 : 1,
    isMobile: device.mobile,
    hasTouch: device.mobile,
  })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    if (device.slow) await slowDown(await context.newCDPSession(page), phoneCpu)
    await page.addInitScript(watchRows, c.done)
    await page.goto(canvasUrl(origin, c))
    await page.waitForFunction(() => globalThis.__kilnPerf?.navMs !== undefined, null, {
      timeout: 60_000,
    })
    const run = await page.evaluate(() => globalThis.__kilnPerf)
    if (errors.length > 0) throw new Error(`The story ${c.story} failed: ${errors.join('; ')}`)
    if (run.ms === null) throw new Error(`The story ${c.story} has no mark kiln-perf-start`)
    if (c.scroll) {
      await page.waitForTimeout(300)
      run.frames = framesOf(await page.evaluate(scrollDiff, SCROLL))
    }
    return run
  } finally {
    await context.close()
  }
}

/** Playwright comes from the desktop package, which has it for the smoke test. */
export function chromium() {
  const require = createRequire(join(ROOT, 'desktop', 'package.json'))
  return require('playwright-core').chromium
}

const line = result =>
  [
    `${result.id} (${result.device}): p90 ${result.time.p90} ms, limit ${result.limitMs} ms`,
    `p50 ${result.time.p50} ms, from the page request p90 ${result.load.p90} ms`,
    ...(result.fps === null
      ? []
      : [`scroll p10 ${result.fps.p10} fps, longest frame ${result.fps.longestMs} ms`]),
    result.pass ? 'pass' : 'FAIL',
  ].join(', ')

async function main() {
  const args = readArgs(process.argv.slice(2))
  if (!existsSync(join(args.dist, 'index.html')))
    throw new Error(`No build in ${args.dist}. Run: pnpm --filter kiln build:jig`)
  const { server, origin } = await serve(args.dist)
  const browser = await chromium().launch({
    ...(args.channel === null ? {} : { channel: args.channel }),
    ...(args.executable === null ? {} : { executablePath: args.executable }),
  })
  try {
    const results = []
    for (const c of args.cases) {
      const runs = []
      for (let i = 0; i < args.runs; i++) {
        runs.push(await runOnce(browser, origin, c, args.phoneCpu))
        console.error(`${c.id}: run ${i + 1} of ${args.runs}, ${Math.round(runs.at(-1).ms)} ms`)
      }
      const result = judge(c, runs)
      results.push(result)
      console.log(line(result))
    }
    const report = {
      ran: new Date().toISOString(),
      browser: browser.version(),
      runs: args.runs,
      phoneCpu: args.phoneCpu,
      network: FOUR_G,
      results,
      findings: findings(results),
    }
    for (const finding of report.findings) console.log(`Finding: ${finding}`)
    if (args.out !== null) writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`)
    if (report.findings.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
    server.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
