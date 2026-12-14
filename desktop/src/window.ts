// The window of the desktop app and its guards (NFR-1), from the security checklist of Electron:
// context isolation, the sandbox, no Node.js in the page (items 2 to 4), no navigation out of
// the app (item 13), no new window (item 14), and shell.openExternal only for github.com (item 15).
// https://github.com/electron/electron/blob/v45.6.1/docs/tutorial/security.md
import { DESKTOP, opensUrl } from '@kiln/host'
import { isAppUrl } from './app.ts'

/** The height of the toolbar of the centre pane (board Main, 52 px). */
export const TITLE_BAR_HEIGHT = 52

/** The options of the BrowserWindow. `platform` is `process.platform`. */
export function windowOptions(preload: string, platform: string) {
  return {
    width: 1280,
    height: 820,
    minWidth: 360,
    minHeight: 480,
    title: 'Kiln',
    // The warm canvas of Kiln. The page has no top bar (D2 of the three-pane plan): the toolbar of
    // the centre and the head of the sidebar are the drag region. macOS keeps its traffic lights
    // over the head of the sidebar, and Windows and Linux get the controls of the system over the
    // end of the toolbar, in its white and its ink.
    backgroundColor: '#f6f4f1',
    titleBarStyle: 'hidden' as const,
    ...(platform === 'darwin'
      ? {}
      : {
          titleBarOverlay: { color: '#ffffff', symbolColor: '#1c1917', height: TITLE_BAR_HEIGHT },
        }),
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      spellcheck: false,
    },
  }
}

/** The page moves only inside the app: a change of the hash is not a navigation. */
export function allowNavigation(url: string): boolean {
  return isAppUrl(url)
}

/**
 * The URL to open in the browser of the system, or null. Only https links to github.com: the
 * pull requests, the install page of the app and the settings page where a user revokes it.
 */
export function externalUrl(url: string): string | null {
  return opensUrl(DESKTOP, url) ? new URL(url).href : null
}

/**
 * The permissions that the app gets: only the write to the clipboard (the Copy button of the
 * sign-in), and only for the app. Each other request is refused.
 * https://github.com/electron/electron/blob/v45.6.1/docs/api/session.md#sessetpermissionrequesthandlerhandler
 */
export function allowPermission(permission: string, requestingUrl: string): boolean {
  return permission === 'clipboard-sanitized-write' && isAppUrl(requestingUrl)
}
