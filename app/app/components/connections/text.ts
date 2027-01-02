// The words of the Connections settings (board Connections). The flow gives the facts; this
// file gives the words.
import type { Connection } from '@kiln/github'
import type { ConnectionAbilities, ConnectionTarget } from '@kiln/host'

/** The date of an install, as the board writes it: "4 December 2026". */
const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export const installedOn = (at: string): string => {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? at : DATE.format(date)
}

export const reposText = ({ repositories }: Connection): string => {
  if (repositories === 'all') return 'All repositories'
  if (repositories === null) return 'Some repositories'
  return repositories === 1 ? '1 repository' : `${repositories} repositories`
}

export const kindText = ({ kind }: Connection): string =>
  kind === 'user' ? 'Personal account' : 'Organization'

export const countText = (count: number): string =>
  count === 1 ? '1 connection' : `${count} connections`

const ON_GITHUB = 'Change repositories on GitHub'

/** Why the page has no Remove, or null when it has one. */
export function noteOf(abilities: ConnectionAbilities): string | null {
  if (abilities.server === 'none')
    return `This build of Kiln has no Kiln server, so it cannot remove a connection or disconnect Kiln. Remove a connection on GitHub with ${ON_GITHUB}.`
  if (abilities.server === 'read-only')
    return `Kiln runs in a different app here, so it cannot remove a connection or disconnect Kiln. Remove a connection on GitHub with ${ON_GITHUB}.`
  if (abilities.server === 'failed')
    return `The Kiln server did not answer, so Kiln cannot remove a connection now. Remove a connection on GitHub with ${ON_GITHUB}.`
  if (!abilities.remove)
    return `The Kiln server has no private key of the Kiln GitHub App, so Kiln cannot remove a connection. Remove it on GitHub with ${ON_GITHUB}.`
  return null
}

/** The title of the confirm. */
export const confirmTitle = (target: ConnectionTarget): string =>
  target.kind === 'remove'
    ? `Remove the connection to ${target.connection.login}?`
    : 'Disconnect Kiln from GitHub?'

/** What stops working after the remove. */
export function confirmText(target: ConnectionTarget, login: string | null): string {
  if (target.kind === 'disconnect')
    return `GitHub removes the permission of Kiln to act for your account ${login ?? ''}. Kiln signs you out of each Kiln app, also the desktop app, and stops each list, review and merge for you until you sign in again.`
  const { connection } = target
  const name = connection.login
  return connection.kind === 'user'
    ? `Kiln can no longer read the repositories of your account ${name}. Their stacks, checks and plans leave the lists of each person who uses Kiln.`
    : `Kiln can no longer read the repositories of the organization ${name}. Their stacks, checks and plans leave the lists of each person in ${name}. Only an owner of ${name} can add it again.`
}

export const confirmAction = (target: ConnectionTarget): string =>
  target.kind === 'remove' ? `Remove ${target.connection.login}` : 'Disconnect Kiln'

/** The note after a remove. */
export function doneText(done: ConnectionTarget, demo: boolean): string {
  if (done.kind === 'remove') return `Removed the connection to ${done.connection.login}.`
  return demo
    ? 'Disconnected. The demo keeps you signed in until a reload.'
    : 'Disconnected. Kiln signs you out.'
}
