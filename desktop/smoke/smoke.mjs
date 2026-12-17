// The smoke test of the desktop app (FR-2, NFR-1): it starts the real Electron build with a fake
// gh on PATH and checks the guards of the main process. No call goes to GitHub: the fake gh has no
// account at the start, and a fake GitHub on 127.0.0.1 answers the device flow of the Kiln GitHub
// App (DEC-25). A build that is not packaged takes the URL of the fake GitHub from
// KILN_DEV_GITHUB_URL and KILN_DEV_API_URL (desktop/src/config.ts).
//
//   pnpm build && pnpm smoke:desktop
//
// On Linux it needs a display: run it under xvfb-run. As root (a container), Chromium needs
// --no-sandbox: set KILN_SMOKE_NO_SANDBOX=1. Playwright drives the browser of Electron.
//
// KILN_SMOKE_APP=<path of Kiln.app> runs the same checks against the packaged macOS app
// (`pnpm package:desktop`, ADR-0007). A packaged app ignores KILN_DEV_GITHUB_URL, so the test
// skips the device flow and checks that the fake GitHub gets no request.
// https://playwright.dev/docs/api/class-electron
import { createServer } from 'node:http'
import { access, mkdtemp, readFile, writeFile, chmod, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright-core')
const packed = process.env.KILN_SMOKE_APP
// The path of the binary: the packaged app, or electron, which downloads it on first use.
const executablePath = packed ? join(packed, 'Contents', 'MacOS', 'Kiln') : require('electron')

const here = dirname(fileURLToPath(import.meta.url))
const main = join(here, '..', 'dist', 'main.cjs')

const results = []
function check(name, pass, detail = '') {
  results.push({ name, pass })
  console.log(`${pass ? 'ok' : 'not ok'} - ${name}${pass || detail === '' ? '' : `: ${detail}`}`)
}

// A fake gh: `gh auth status` prints the file $KILN_FAKE_GH_STATUS, `gh auth token` a fake token.
const fake = await mkdtemp(join(tmpdir(), 'kiln-smoke-'))
const status = join(fake, 'status.json')
await writeFile(status, JSON.stringify({ hosts: { 'github.com': [] } }))
await writeFile(
  join(fake, 'gh'),
  `#!/bin/sh\ncase "$1 $2" in\n  "auth status") cat "$KILN_FAKE_GH_STATUS" ;;\n  "auth token") echo gho_smoke ;;\n  *) exit 1 ;;\nesac\n`,
)
await chmod(join(fake, 'gh'), 0o755)

// A fake GitHub for the device flow. It records each request: the route, the body and the token.
const github = []
const fakeGitHub = createServer((req, res) => {
  let body = ''
  req.on('data', chunk => (body += chunk))
  req.on('end', () => {
    github.push({
      route: `${req.method} ${req.url}`,
      body,
      authorization: req.headers.authorization,
    })
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    if (req.url === '/login/device/code')
      return send(200, {
        device_code: 'dc_smoke',
        user_code: 'SMOK-E123',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 1,
      })
    if (req.url === '/login/oauth/access_token')
      return send(200, { access_token: 'ghu_smoke', token_type: 'bearer', scope: '' })
    if (req.url === '/api/user') return send(200, { login: 'smoke-app', id: 1 })
    send(404, { message: 'Not Found' })
  })
})
await new Promise(resolve => fakeGitHub.listen(0, '127.0.0.1', resolve))
const githubUrl = `http://127.0.0.1:${fakeGitHub.address().port}`

const app = await electron.launch({
  executablePath,
  args: [
    ...(process.env.KILN_SMOKE_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    ...(packed ? [] : [main]),
  ],
  env: {
    ...process.env,
    PATH: [fake, process.env.PATH].join(delimiter),
    KILN_FAKE_GH_STATUS: status,
    KILN_CLIENT_ID: 'Iv23liSmoke',
    KILN_DEV_GITHUB_URL: githubUrl,
    KILN_DEV_API_URL: `${githubUrl}/api`,
    // The agent of an interview (K-4): a build that is not packaged runs this fake one.
    KILN_DEV_AGENT: join(here, 'fake-agent.mjs'),
  },
})
const logs = []
app.process().stdout?.on('data', data => logs.push(String(data)))
app.process().stderr?.on('data', data => logs.push(String(data)))

/** Texts with one space for each run of white space. */
const flat = texts => texts.map(text => text.replace(/\s+/g, ' ').trim())

try {
  const page = await app.firstWindow()
  await page.waitForSelector('[data-test-kiln-gh-sign-in]', { timeout: 20_000 })

  const prefs = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
  )
  check(
    'the window has context isolation, the sandbox and web security, and no Node.js',
    prefs.contextIsolation === true &&
      prefs.sandbox === true &&
      prefs.nodeIntegration === false &&
      prefs.webSecurity === true,
    JSON.stringify(prefs),
  )
  check(
    'the page is the app at kiln://app',
    page.url().startsWith('kiln://app/index.html'),
    page.url(),
  )

  const globals = await page.evaluate(() => ({
    require: typeof globalThis.require,
    process: typeof globalThis.process,
    module: typeof globalThis.module,
    kiln: Object.keys(globalThis.kiln ?? {}).sort(),
  }))
  check(
    'the page has no require, process or module, and kiln has only invoke and platform',
    globals.require === 'undefined' &&
      globals.process === 'undefined' &&
      globals.module === 'undefined' &&
      globals.kiln.join() === 'invoke,platform',
    JSON.stringify(globals),
  )

  const policy = await app.evaluate(async ({ net }) => {
    const answer = await net.fetch('kiln://app/index.html')
    return answer.headers.get('content-security-policy')
  })
  check(
    'the app files come with the policy of the desktop (connect-src none)',
    typeof policy === 'string' && policy.includes("connect-src 'none'"),
    String(policy),
  )

  check(
    'with no gh account, the page shows the gh sign-in',
    (await page.textContent('[data-test-kiln-gh-sign-in-title]'))?.trim() === 'Sign in to GitHub',
  )

  await page.getByRole('button', { name: 'Copy the command' }).click()
  await page.getByText('Kiln copied the command.').waitFor()
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
  check('Copy puts gh auth login on the clipboard', copied === 'gh auth login', copied)

  const refused = await page.evaluate(() => globalThis.kiln.invoke('shell:open', { url: 'x' }))
  check('the main process refuses a channel that is not in the allowlist', refused === null)

  const stranger = await page.evaluate(() =>
    globalThis.kiln.invoke('github:graphql', {
      query: 'query KilnList { viewer { login } }',
      variables: {},
      account: 'nobody',
    }),
  )
  check(
    'the main process gets no token for an account that Kiln does not list',
    stranger?.ok === false && stranger.error.message === 'Kiln has no account nobody',
    JSON.stringify(stranger),
  )

  // The sign-in with the Kiln GitHub App, by the device flow (FR-2, DEC-25). A packaged app
  // sends it only to the real GitHub, so the test does not start it there.
  if (!packed) {
    await page.getByRole('button', { name: 'Sign in with the Kiln GitHub App' }).click()
    const code = (
      await page.locator('[data-test-kiln-device-code]').textContent({ timeout: 10_000 })
    )?.trim()
    check('the page shows the user code of GitHub', code === 'SMOK-E123', String(code))
    const link = await page
      .getByRole('link', { name: 'Open GitHub to enter the code' })
      .getAttribute('href')
    check(
      'the page links the page of GitHub for the code',
      link === 'https://github.com/login/device',
      String(link),
    )
    await page.waitForSelector('[data-test-kiln-gh-sign-in]', {
      state: 'detached',
      timeout: 15_000,
    })
    const html = await page.content()
    check(
      'after the approval, the page leaves the sign-in, and has no device code and no token',
      !html.includes('dc_smoke') && !html.includes('ghu_smoke'),
    )
    const routes = github.map(request => request.route)
    check(
      'the main process asks for a code, polls, then reads the login with the new token',
      routes.slice(0, 3).join() ===
        'POST /login/device/code,POST /login/oauth/access_token,GET /api/user' &&
        github[2].authorization === 'Bearer ghu_smoke',
      routes.join(),
    )
    check(
      'the device flow sends the client ID and no client secret',
      JSON.parse(github[0].body).client_id === 'Iv23liSmoke' &&
        github.slice(0, 2).every(request => !request.body.includes('client_secret')),
      github
        .slice(0, 2)
        .map(request => request.body)
        .join(' '),
    )
    // getSelectedStorageBackend is only on Linux. macOS and Windows always have a secret store.
    const backend = await app.evaluate(({ safeStorage }) =>
      process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : 'system',
    )
    const sealed = join(
      await app.evaluate(({ app }) => app.getPath('userData')),
      'kiln-app-accounts.bin',
    )
    const onDisk = await access(sealed).then(
      () => readFile(sealed, 'utf8'),
      () => null,
    )
    if (backend === 'basic_text')
      check(
        'with no secret store, the main process writes no token to the disk',
        onDisk === null && logs.join('').includes('in memory only'),
        String(onDisk),
      )
    else {
      check(
        'the token on the disk is sealed by the system',
        onDisk !== null && !onDisk.includes('ghu_smoke'),
      )
      await rm(sealed, { force: true })
    }
  }

  await writeFile(
    status,
    JSON.stringify({ hosts: { 'github.com': [{ login: 'smoke-user', active: true }] } }),
  )
  const listed = await page.evaluate(() => globalThis.kiln.invoke('accounts:list', {}))
  check(
    'the main process lists the accounts of gh first, then the account of the app',
    listed?.ok === true &&
      listed.value.map(account => `${account.login}:${account.source}`).join() ===
        (packed ? 'smoke-user:gh' : 'smoke-user:gh,smoke-app:app'),
    JSON.stringify(listed),
  )

  await page.evaluate(() => {
    globalThis.open('kiln://other/index.html')
    globalThis.location.href = 'kiln://other/index.html'
  })
  await page.waitForTimeout(500)
  const windows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  check(
    'the page opens no window, and does not leave the app',
    windows === 1 && page.url().startsWith('kiln://app/'),
    `${windows} windows, ${page.url()}`,
  )

  // An interview with Foreman (K-4). A packaged app runs only the real agent, so the test does
  // not start a turn there. The test answers the folder dialog of the system.
  if (!packed) {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    }, fake)
    const turn = await page.evaluate(async () => {
      const call = async (channel, payload) => {
        const reply = await globalThis.kiln.invoke(channel, payload)
        if (reply?.ok !== true) throw new Error(JSON.stringify(reply))
        return reply.value
      }
      const { id, folder } = await call('foreman:open', {})
      const history = [{ role: 'user', content: [{ type: 'text', text: 'An idea' }] }]
      await call('foreman:start', { id, input: { turnId: 't1', history } })
      let text = ''
      for (let done = false; !done;) {
        const next = await call('foreman:next', { id })
        for (const event of next.events) if (event.type === 'text-delta') text += event.text
        done = next.done
      }
      return { folder, text }
    })
    check(
      'the agent of an interview runs in the main process, in the folder of the dialog',
      turn.folder === fake && turn.text.startsWith('The fake agent runs in '),
      JSON.stringify(turn),
    )
    const path = await page.evaluate(() =>
      globalThis.kiln.invoke('foreman:start', { id: 'interview-1', command: 'sh', cwd: '/' }),
    )
    check('the main process refuses a turn with a command and no input', path === null)

    // Design A: a feature goes from its idea to its PRD and its ADR in the window, with the fake
    // agent in the main process. Each page has its own approval.
    // With KILN_SMOKE_SHOTS, the test writes a picture of each screen of design A to that folder.
    const shot = async name => {
      const folder = process.env.KILN_SMOKE_SHOTS
      if (folder) await page.screenshot({ path: join(folder, `${name}.png`) })
    }
    const tabs = () => page.locator('[data-test-kiln-feature-tab]').allInnerTexts().then(flat)
    const steps = () => page.locator('[data-test-kiln-feature-step]').allInnerTexts().then(flat)
    const answer = async text => {
      await page.locator('.kiln-interview-chat textarea').fill(text)
      await page.keyboard.press('Enter')
      await page.getByRole('button', { name: 'Approve' }).waitFor()
    }
    const approve = async state => {
      await page.getByRole('button', { name: 'Approve' }).click()
      await page.getByText(state, { exact: true }).first().waitFor()
    }
    await page.evaluate(() => (globalThis.location.hash = '#/interviews'))
    await page.locator('#iv-text').fill('A smoke feature')
    await shot('a1-start')
    await page.getByRole('button', { name: 'Choose the repo and start' }).click()
    await page.getByText('The fake agent runs in').waitFor()
    check(
      'a new feature is at the Idea step, with no document',
      (await steps()).join() === '1 Idea (now),2 PRD (later),3 ADRs (later),4 Stack (later)' &&
        (await tabs()).join() === 'Idea Not started,PRD Not started,ADRs Not started',
      `${await steps()} / ${await tabs()}`,
    )
    await shot('a2-idea')
    await answer('The first answer')
    await shot('a3-approve')
    check('the idea page waits for an approval', (await tabs())[0] === 'Idea Waits for you')
    await approve('Start the PRD interview')
    check('after the approval, the idea is approved', (await tabs())[0] === 'Idea Approved')

    await page.getByRole('button', { name: 'Start the PRD interview' }).click()
    await page.getByText('/skillsaw:prd docs/ideas/2026-12-16-smoke/index.html').waitFor()
    await page.getByText('The fake agent runs in').waitFor()
    // Board A4: the question is a card, and a click on a choice is the answer.
    const card = page.locator('[data-test-kiln-interview-question]')
    const choices = flat(await card.locator('[data-test-kiln-interview-choice]').allInnerTexts())
    check(
      'the question of the agent is a card with its count, its reason and its numbered choices',
      flat([await card.locator('[data-test-kiln-interview-question-prompt]').innerText()])[0] ===
        'Which answer?' &&
        (await card.locator('[data-test-kiln-interview-question-count]').textContent()) ===
          '1 of 2' &&
        (await card.getByText('Why I ask: the test needs a card.').count()) === 1 &&
        choices.join() === '1 The first choice,2 The second choice',
      choices.join(),
    )
    await shot('a4-prd')
    await card.getByRole('button', { name: 'The second choice' }).click()
    await page.getByRole('button', { name: 'Approve' }).waitFor()
    // The text is in the question of the agent, and now in the answer of the user.
    const said = await page.locator('.kiln-interview-chat').getByText('The second choice').count()
    check(
      'a click on a choice sends it as the answer, and the card goes away',
      (await card.count()) === 0 && said === 2,
      `${await card.count()} cards, ${said} texts`,
    )
    await approve('PRD Approved')
    await shot('a5-adr')
    await approve('ADRs 1 of 1')
    check(
      'the PRD interview starts from the idea page, and its PRD and ADR have one approval each',
      (await tabs()).join() === 'Idea Approved,PRD Approved,ADRs 1 of 1' &&
        (await steps()).join() === '✓ Idea (done),✓ PRD (done),✓ ADRs (done),4 Stack (now)',
      `${await steps()} / ${await tabs()}`,
    )
    check(
      'a turn that ends well shows no toast over the documents',
      (await page.getByText('The answer is done.').count()) === 0,
    )
    await page.getByRole('button', { name: /Stack/ }).click()
    await shot('a6-feature')
    const documents = await page.locator('[data-test-kiln-feature-document]').allInnerTexts()
    check(
      'the Stack step lists the three documents of the feature',
      flat(documents).join() ===
        'Idea docs/ideas/2026-12-16-smoke/index.html Approved,PRD docs/prd/2026-12-16-smoke/index.html Approved,ADR docs/adr/0001-smoke/index.html Approved',
      flat(documents).join(),
    )
    // Features on disk: after a reload of the page, Kiln still has the feature and its documents.
    await page.reload()
    await page.locator('[data-test-kiln-feature-link]').first().click()
    await page.locator('[data-test-kiln-feature-document]').first().waitFor()
    const kept = await page.locator('[data-test-kiln-feature-document]').allInnerTexts()
    check(
      'after a reload, Kiln shows the feature with its three approved documents, no chat and no next interview',
      flat(kept).join() === flat(documents).join() &&
        (await page.locator('[data-test-kiln-feature-next]').count()) === 0 &&
        (await page.locator('[data-test-kiln-feature-session]').count()) === 0,
      flat(kept).join(),
    )
    await shot('a7-kept')
  }

  if (process.env.KILN_SMOKE_SHOT) await page.screenshot({ path: process.env.KILN_SMOKE_SHOT })
} catch (error) {
  check('the smoke test ran to the end', false, error instanceof Error ? error.message : error)
} finally {
  await app.close()
  fakeGitHub.close()
  await rm(fake, { recursive: true, force: true })
}

if (packed)
  check(
    'the packaged app ignores KILN_DEV_GITHUB_URL: the fake GitHub gets no request',
    github.length === 0,
    github.map(request => request.route).join(),
  )

check(
  'the main process logged the refused channel',
  logs.join('').includes('Kiln refused the IPC channel shell:open'),
)

const failed = results.filter(result => !result.pass).length
console.log(`# ${results.length - failed} of ${results.length} checks pass`)
process.exit(failed === 0 ? 0 : 1)
