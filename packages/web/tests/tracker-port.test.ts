// The team room of the tracker in the PWA (Kiln Tracker WI-13): WebHost asks GET /teams for the
// teams of the user, then opens the room `team:<KEY>` of the first one with the session token.
// The test gives its own room opener, so no socket opens.
import { describe, expect, it } from 'vitest'
import type { TeamSource } from '@kiln/host'
import { WebHost, type TeamRoomOptions } from '@kiln/web'

const SERVER = 'https://kiln-server.example.com'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function setup(answers: Response[]) {
  const opened: TeamRoomOptions[] = []
  const fetch = async () => {
    const answer = answers.shift()
    if (!answer) throw new Error('no answer left')
    return answer
  }
  const source = { login: 'joegaudet' } as TeamSource
  const host = new WebHost(
    { token: 'ghu_1', login: 'joegaudet' },
    fetch as typeof globalThis.fetch,
    {
      trackerServer: SERVER,
      openRoom: async options => {
        opened.push(options)
        return source
      },
    },
  )
  return { host, opened, source }
}

describe('WebHost: the team room of the tracker', () => {
  it('has no tracker when the build has no Kiln server', () => {
    expect(
      new WebHost({ token: 'ghu_1', login: 'joegaudet' }, globalThis.fetch).tracker,
    ).toBeUndefined()
  })

  it('opens the room of the first team of the user once, with the session token', async () => {
    const { host, opened, source } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ teams: ['HAR', 'OPS'] }),
    ])
    expect(await host.tracker!.openTeam()).toBe(source)
    expect(await host.tracker!.openTeam()).toBe(source)
    expect(opened.map(o => [o.url, o.team, o.login])).toEqual([
      ['wss://kiln-server.example.com/dovetail/ws', 'HAR', 'joegaudet'],
    ])
    expect(await opened[0]!.token()).toBe('s_1')
    // NFR-4: an edit with no network stays for the next start.
    expect(opened[0]!.keepUnsent).toBe(true)
  })

  it('fails when GET /teams fails, and asks again at the next open', async () => {
    const { host, opened, source } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ error: 'down' }, 503),
      json({ teams: ['HAR'] }),
    ])
    await expect(host.tracker!.openTeam()).rejects.toThrow('503')
    expect(await host.tracker!.openTeam()).toBe(source)
    expect(opened.map(o => o.team)).toEqual(['HAR'])
  })

  it('opens no room for a user in no team', async () => {
    const { host, opened } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ teams: [] }),
    ])
    expect(await host.tracker!.openTeam()).toBeNull()
    expect(opened).toEqual([])
  })
})
