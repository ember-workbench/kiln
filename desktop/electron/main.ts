// The main process of the desktop app (DEC-12, NFR-1). It serves the Ember app at kiln://app,
// opens one window, and answers the page on one IPC channel through the router. The tokens of gh
// and of the Kiln GitHub App stay here. The guards follow the security checklist of Electron.
// https://github.com/electron/electron/blob/v45.6.1/docs/tutorial/security.md
// https://github.com/electron/electron/blob/v45.6.1/docs/api/protocol.md
// https://github.com/electron/electron/blob/v45.6.1/docs/api/app.md (getPath, isPackaged)
import { execFile } from 'node:child_process'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  safeStorage,
  session,
  shell,
} from 'electron'
import { AcpAgent } from '@foreman-ts/agent-acp'
import { foremanSessions } from '@kiln/host'
import { APP_SCHEME, APP_URL, appDir } from '../src/app.ts'
import { AppAccounts, type VaultFile } from '../src/app-accounts.ts'
import { desktopConfig } from '../src/config.ts'
import { sleep } from '../src/device-flow.ts'
import { GhAccounts } from '../src/gh.ts'
import { appFile, contentType, DESKTOP_POLICY } from '../src/protocol.ts'
import { createRouter } from '../src/router.ts'
import { safeStorageVault } from '../src/vault.ts'
import { allowNavigation, allowPermission, externalUrl, windowOptions } from '../src/window.ts'

/** The build of the Ember app: the same files as the PWA (FR-1). */
const APP_DIR = appDir(__dirname, app.isPackaged)

// An app that starts from the Finder gets a short PATH, with no Homebrew. gh is often there.
if (process.platform === 'darwin')
  process.env.PATH = [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].join(delimiter)

// Before the ready event: the scheme is standard and secure, so the page has an origin.
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

const run = promisify(execFile)
const gh = new GhAccounts(async (file, args) => {
  const { stdout } = await run(file, args, { encoding: 'utf8', timeout: 15_000, windowsHide: true })
  return { stdout }
})

const settings = desktopConfig(process.env, app.isPackaged)

/** The sealed file of the app accounts. A write goes to a new file first, then takes its place. */
function sealedFile(path: string): VaultFile {
  return {
    read: () =>
      readFile(path).then(
        bytes => new Uint8Array(bytes),
        () => null,
      ),
    write: async bytes => {
      await writeFile(`${path}.new`, bytes, { mode: 0o600 })
      await rename(`${path}.new`, path)
    },
  }
}

async function serve(request: Request): Promise<Response> {
  const file = appFile(request.url, APP_DIR)
  if (file === null) return new Response('Not found', { status: 404 })
  try {
    const body = await readFile(file)
    return new Response(body, {
      headers: { 'content-type': contentType(file), 'content-security-policy': DESKTOP_POLICY },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}

function open(): void {
  const window = new BrowserWindow(windowOptions(join(__dirname, 'preload.cjs'), process.platform))
  void window.loadURL(APP_URL)
}

// Items 13 to 15: no navigation out of the app, no new window, and only github.com links go to
// the browser of the system.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (!allowNavigation(url)) event.preventDefault()
  })
  contents.setWindowOpenHandler(({ url }) => {
    const external = externalUrl(url)
    if (external !== null) setImmediate(() => void shell.openExternal(external))
    return { action: 'deny' }
  })
})

void app.whenReady().then(() => {
  // Item 5: the app gets only the write to the clipboard. Each other request is refused.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) =>
    callback(allowPermission(permission, details.requestingUrl)),
  )
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) =>
    allowPermission(permission, origin),
  )
  protocol.handle(APP_SCHEME, serve)
  const log = (line: string) => console.warn(line)
  const appAccounts = new AppAccounts({
    vault: safeStorageVault(safeStorage, process.platform),
    file: sealedFile(join(app.getPath('userData'), 'kiln-app-accounts.bin')),
    fetch: globalThis.fetch,
    server: settings.server,
    now: Date.now,
    log,
  })
  // The interviews with Foreman (K-4). The page picks no command and no path: the command is a
  // setting of the build, and the folder comes from the folder dialog of the system.
  const [command = '', ...args] = settings.agent
  const foreman = foremanSessions({
    agentFor: cwd => new AcpAgent({ name: 'claude', command, args, cwd, keepSession: true }),
    pickFolder: async () => {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'The repo of the interview',
        properties: ['openDirectory'],
      })
      return canceled ? null : (filePaths[0] ?? null)
    },
  })
  app.on('before-quit', () => foreman.closeAll())
  const route = createRouter({
    accounts: gh,
    app: appAccounts,
    device: {
      clientId: settings.clientId,
      now: Date.now,
      sleep,
      ...(settings.githubUrl === undefined ? {} : { githubUrl: settings.githubUrl }),
    },
    fetch: globalThis.fetch,
    foreman,
    ...(settings.apiUrl === undefined ? {} : { apiUrl: settings.apiUrl }),
    log,
  })
  ipcMain.handle('kiln', (event, channel: unknown, payload: unknown) =>
    route(channel, payload, event.senderFrame),
  )
  open()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) open()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
