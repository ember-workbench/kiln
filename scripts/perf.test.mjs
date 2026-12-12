import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { CASES, canvasUrl, fileOf, findings, framesOf, judge, readArgs, typeOf } from './perf.mjs'

const byId = id => CASES.find(c => c.id === id)

test('the cases are the limits of NFR-5, and of NFR-1 of the Tracker PRD', () => {
  assert.deepEqual(
    CASES.map(c => [c.id, c.device, c.limitMs, c.scroll]),
    [
      ['list', 'desktop', 3000, false],
      ['frame', 'desktop', 2000, false],
      ['files', 'desktop', 1000, true],
      ['files-phone', 'phone', 2000, true],
      ['stick', 'desktop', 100, false],
      ['stick-range', 'desktop', 1000, false],
    ],
  )
  // The first draw of the bars, then the range from the Web Worker.
  assert.equal(byId('stick').story, 'Kiln/Perf/Story stick, 1,000 work items')
  assert.deepEqual(byId('stick').done, ['[data-test-kiln-stick] [role="gridcell"][data-bar-id]'])
  assert.equal(byId('stick-range').story, 'Kiln/Perf/Story stick, 1,000 work items')
  assert.deepEqual(byId('stick-range').done, ['[data-test-kiln-stick-stats][data-range="ready"]'])
  assert.equal(byId('list').story, 'Kiln/Perf/Created, 100 pull requests')
  assert.equal(byId('frame').story, 'Kiln/Perf/PR frame')
  assert.equal(byId('files-phone').story, 'Kiln/Perf/Files changed, 3,000 lines')
})

test('the URL opens the story alone, with the 4G answers on a phone', () => {
  assert.equal(
    canvasUrl('http://127.0.0.1:4500', byId('list')),
    'http://127.0.0.1:4500/?jig-canvas&story=Kiln%2FPerf%2FCreated%2C%20100%20pull%20requests',
  )
  assert.equal(
    canvasUrl('http://127.0.0.1:4500', byId('files-phone')),
    'http://127.0.0.1:4500/?jig-canvas&story=Kiln%2FPerf%2FFiles%20changed%2C%203%2C000%20lines&kiln-network=4g',
  )
})

test('the arguments: 20 runs of each case by default', () => {
  const args = readArgs([])
  assert.equal(args.runs, 20)
  assert.deepEqual(
    args.cases.map(c => c.id),
    ['list', 'frame', 'files', 'files-phone', 'stick', 'stick-range'],
  )
  assert.equal(args.phoneCpu, 4)
  assert.equal(args.out, null)
  assert.equal(args.executable, null)
  assert.equal(args.channel, null)
  assert.match(args.dist, /app[/\\]dist-jig$/)
})

test('the arguments: some cases, the runs, the browser and the report', () => {
  const args = readArgs([
    '--case',
    'files',
    '--case',
    'files-phone',
    '--runs',
    '5',
    '--channel',
    'chrome',
    '--phone-cpu',
    '6',
    '--out',
    'perf.json',
  ])
  assert.deepEqual(
    args.cases.map(c => c.id),
    ['files', 'files-phone'],
  )
  assert.equal(args.runs, 5)
  assert.equal(args.channel, 'chrome')
  assert.equal(args.phoneCpu, 6)
  assert.equal(args.out, 'perf.json')
})

test('the arguments: an unknown case and a bad number stop the script', () => {
  assert.throws(() => readArgs(['--case', 'tree']), /No case tree. The cases: list, frame/)
  assert.throws(() => readArgs(['--runs', 'many']), /--runs must be a whole number/)
  assert.throws(() => readArgs(['--runs', '0']), /--runs must be 1 or more/)
})

test('the frames of a scroll: the rate and the longest frame', () => {
  // 61 frames of 16.67 ms, then one of 50 ms.
  const times = Array.from({ length: 61 }, (_, i) => i * (1000 / 60))
  times.push(times.at(-1) + 50)
  const frames = framesOf(times)
  assert.equal(frames.fps, 58.1)
  assert.equal(frames.longestMs, 50)
  assert.deepEqual(framesOf([0]), { fps: 0, longestMs: 0 })
})

test('judge: the 90th percentile of the times against the limit', () => {
  const times = [400, 420, 410, 900, 430, 440, 450, 460, 470, 1200]
  const result = judge(
    byId('files'),
    times.map(ms => ({ ms, navMs: ms + 300, frames: { fps: 60, longestMs: 17 } })),
  )
  assert.deepEqual(result.time, { n: 10, p50: 440, p90: 900, max: 1200 })
  assert.equal(result.pass, true)
  assert.equal(result.time.p90 <= result.limitMs, true)
  assert.deepEqual(result.load, { n: 10, p50: 740, p90: 1200, max: 1500 })
  assert.deepEqual(result.fps, { n: 10, p10: 60, min: 60, longestMs: 17, pass: true })
})

test('judge: a slow case or a slow scroll fails', () => {
  const slow = judge(
    byId('frame'),
    Array.from({ length: 10 }, (_, i) => ({ ms: 1500 + i * 100, navMs: 2000 })),
  )
  assert.equal(slow.time.p90, 2300)
  assert.equal(slow.pass, false)
  assert.equal(slow.fps, null)

  const choppy = judge(
    byId('files'),
    Array.from({ length: 10 }, (_, i) => ({
      ms: 500,
      navMs: 800,
      frames: { fps: i === 0 ? 31 : 59, longestMs: i === 0 ? 120 : 18 },
    })),
  )
  assert.equal(choppy.time.p90, 500)
  assert.deepEqual(choppy.fps, { n: 10, p10: 31, min: 31, longestMs: 120, pass: false })
  assert.equal(choppy.pass, false)

  assert.deepEqual(findings([slow, choppy]), [
    'frame (desktop): the 90th percentile is 2300 ms, over the limit of 2000 ms.',
    'files (desktop): the scroll has 31 frames each second at the 10th percentile, under 50.',
  ])
})

test('the server gives only the files of the build', () => {
  const dist = join('/srv', 'dist-jig')
  assert.equal(fileOf(dist, '/'), join(dist, 'index.html'))
  assert.equal(fileOf(dist, '/?jig-canvas&story=x'), join(dist, 'index.html'))
  assert.equal(fileOf(dist, '/assets/main.js'), join(dist, 'assets', 'main.js'))
  assert.equal(fileOf(dist, '/assets/a%20b.css'), join(dist, 'assets', 'a b.css'))
  // The URL parser removes the dot segments. An encoded slash does not make one.
  assert.equal(fileOf(dist, '/../secret.txt'), join(dist, 'secret.txt'))
  assert.equal(fileOf(dist, '/..%2f..%2fsecret.txt'), null)
  assert.equal(fileOf(dist, '/%E0%A4%A'), null)
  assert.equal(typeOf('a/main.js'), 'text/javascript; charset=utf-8')
  assert.equal(typeOf('index.html'), 'text/html; charset=utf-8')
  assert.equal(typeOf('icons/kiln.svg'), 'image/svg+xml')
  assert.equal(typeOf('blob.bin'), 'application/octet-stream')
})
