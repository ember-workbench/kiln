import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// Not the index of @kiln/host: it has the Switchyard machines, and Node type stripping cannot
// read their decorators.
import {
  linksAnswer,
  listAnswer,
  restackAnswer,
  stack12Nodes,
} from '../packages/host/src/fixtures.ts'
import { readArgs, REVOKE_URL, runFw1 } from './fw1.mjs'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const START = Date.parse('2026-12-05T10:00:00Z')
const SERVER = 'https://kiln-auth.ember-workbench.dev'
const PERMISSIONS = {
  pull_requests: 'write',
  contents: 'write',
  checks: 'read',
  actions: 'write',
  statuses: 'read',
  metadata: 'read',
}

/** A wire answer of GraphQL: rateLimit is a field of data. */
const wire = answer => ({ data: { ...answer.data, rateLimit: answer.rateLimit } })

/**
 * A fake github.com, api.github.com and auth worker, with the answers of the GitHub docs. The
 * tokens have the word SECRET, so the test can look for them in the output.
 */
function fakeGitHub(options = {}) {
  const clock = { now: START }
  const requests = []
  let polls = 0
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const headers = new Headers(init.headers)
    const body = init.body === undefined ? null : JSON.parse(String(init.body))
    requests.push({
      method: init.method ?? 'GET',
      url: `${url.origin}${url.pathname}`,
      authorization: headers.get('authorization'),
      origin: headers.get('origin'),
      redirect: init.redirect ?? 'follow',
      body,
    })
    const route = `${init.method ?? 'GET'} ${url.origin}${url.pathname}`
    switch (route) {
      case 'POST https://github.com/login/device/code':
        return json({
          device_code: 'dc_SECRET',
          user_code: 'FW1C-ODE1',
          verification_uri: 'https://github.com/login/device',
          expires_in: 899,
          interval: 5,
        })
      case 'POST https://github.com/login/oauth/access_token':
        if (options.denied) return json({ error: 'access_denied' })
        if (polls++ === 0) return json({ error: 'authorization_pending' })
        return json({
          access_token: 'ghu_SECRET',
          expires_in: 28800,
          refresh_token: 'ghr_SECRET',
          refresh_token_expires_in: 15897600,
          token_type: 'bearer',
          scope: '',
        })
      case 'GET https://api.github.com/user':
        return json({ login: 'joegaudet', id: 1 })
      case 'GET https://api.github.com/user/installations':
        return json({
          total_count: 1,
          installations: [
            {
              id: 7,
              account: { login: 'joegaudet' },
              repository_selection: 'selected',
              permissions: PERMISSIONS,
            },
          ],
        })
      case 'GET https://api.github.com/user/installations/7/repositories':
        return json({
          total_count: 2,
          repositories: [
            { full_name: 'ember-workbench/kiln' },
            { full_name: 'ember-workbench/harnessed' },
          ],
        })
      case 'GET https://api.github.com/repos/acme/private':
        return json({ message: 'Not Found' }, 404)
      case 'POST https://api.github.com/graphql': {
        const name = /query (\w+)/.exec(body.query)?.[1]
        if (name === 'KilnList') {
          if (options.listError)
            return json({ data: null, errors: [{ type: 'FORBIDDEN', message: options.listError }] })
          return json(wire(listAnswer(stack12Nodes(), { remaining: 4990 })))
        }
        if (name === 'KilnRestack') return json(wire(restackAnswer({})(body.variables)))
        if (name === 'KilnLinks') return json(wire(linksAnswer()(body.variables)))
        if (name === 'KilnOutside')
          return json({
            data: { repository: null },
            errors: [
              {
                type: 'NOT_FOUND',
                message: "Could not resolve to a Repository with the name 'acme/private'.",
              },
            ],
          })
        return json({ errors: [{ message: `No such query ${name}` }] })
      }
      case 'GET https://github.com/settings/apps/authorizations':
        return new Response(null, {
          status: 302,
          headers: {
            location: 'https://github.com/login?return_to=%2Fsettings%2Fapps%2Fauthorizations',
          },
        })
      case `POST ${SERVER}/auth/refresh`:
        return json({
          accessToken: 'ghu_SECRET_TWO',
          expiresIn: 28800,
          refreshToken: 'ghr_SECRET_TWO',
          refreshTokenExpiresIn: 15897600,
        })
      default:
        return json({ message: `No route ${route}` }, 404)
    }
  }
  const sleep = async ms => {
    clock.now += ms
  }
  return { fetch, sleep, now: () => clock.now, requests }
}

async function run(github, options = {}) {
  const log = []
  const report = await runFw1({
    fetch: github.fetch,
    sleep: github.sleep,
    now: github.now,
    log: line => log.push(line),
    clientId: 'Iv23liKilnDev',
    outside: null,
    server: null,
    ...options,
  })
  return { report, log }
}

test('signs in by the device flow and records the lives of the tokens (FW-1, DEC-25)', async () => {
  const github = fakeGitHub()

  const { report, log } = await run(github)

  assert.ok(log.includes('Open https://github.com/login/device and enter the code FW1C-ODE1.'))
  assert.deepEqual(report.deviceFlow, {
    verificationUri: 'https://github.com/login/device',
    interval: 5,
    expiresInMinutes: 15,
  })
  assert.deepEqual(report.tokens, {
    expiresInHours: 8,
    refreshToken: true,
    refreshTokenExpiresInDays: 184,
  })
  assert.equal(report.viewer, 'joegaudet')
  const [device] = github.requests
  assert.deepEqual(device.body, { client_id: 'Iv23liKilnDev' })
})

test('lists what a user token of the app can reach', async () => {
  const github = fakeGitHub()

  const { report } = await run(github)

  assert.deepEqual(report.installations, [
    {
      id: 7,
      account: 'joegaudet',
      repositorySelection: 'selected',
      permissions: PERMISSIONS,
      repositories: ['ember-workbench/kiln', 'ember-workbench/harnessed'],
    },
  ])
  const calls = github.requests.filter(r => r.url.startsWith('https://api.github.com'))
  assert.ok(calls.every(r => r.authorization === 'Bearer ghu_SECRET'))
})

test('runs the two lists of Kiln with its own loader, and records the points of each query', async () => {
  const github = fakeGitHub()

  const { report } = await run(github)

  assert.deepEqual(
    report.lists.map(({ kind, queries, pullRequests, groups, more, error }) => ({
      kind,
      queries: queries.map(q => q.name),
      pullRequests,
      groups,
      more,
      error,
    })),
    [
      {
        kind: 'created',
        queries: ['KilnList', 'KilnRestack'],
        pullRequests: 4,
        groups: 1,
        more: false,
        error: null,
      },
      {
        kind: 'review-requests',
        queries: ['KilnList', 'KilnRestack'],
        pullRequests: 4,
        groups: 1,
        more: false,
        error: null,
      },
    ],
  )
  assert.deepEqual(report.lists[0].queries[0], { name: 'KilnList', cost: 1, remaining: 4990 })
})

test('reads the links of the repos of the lists from the default branch (FR-7), with the cost', async () => {
  const { report } = await run(fakeGitHub())

  assert.deepEqual(report.links, {
    queries: [{ name: 'KilnLinks', cost: 1, remaining: 4988 }],
    repos: [
      { repo: 'ember-workbench/ember-lattice', state: 'ok', folder: 'docs', issues: 2, items: 2 },
    ],
  })
})

test('records the error of a list and goes on with the other checks', async () => {
  const { report } = await run(fakeGitHub({ listError: 'Resource not accessible by integration' }))

  assert.equal(report.lists[0].error, 'Resource not accessible by integration')
  assert.equal(report.revokePage.status, 302)
})

test('checks a repo outside the installation with REST and GraphQL', async () => {
  const { report } = await run(fakeGitHub(), { outside: 'acme/private' })

  assert.deepEqual(report.outside, { repo: 'acme/private', rest: 404, graphql: 'NOT_FOUND' })
})

test('checks that the revoke page of the sign-in screen is a page of GitHub', async () => {
  const github = fakeGitHub()

  const { report } = await run(github)

  assert.deepEqual(report.revokePage, {
    url: REVOKE_URL,
    status: 302,
    location: 'https://github.com/login',
  })
  assert.equal(github.requests.find(r => r.url === REVOKE_URL).redirect, 'manual')
  assert.equal(github.requests.find(r => r.url === REVOKE_URL).authorization, null)
})

test('the revoke URL is the one of the sign-in screen', () => {
  const source = readFileSync(new URL('../packages/web/src/sign-in.ts', import.meta.url), 'utf8')
  assert.ok(source.includes(`export const REVOKE_URL = '${REVOKE_URL}'`))
})

test('refreshes the token through the worker with the code of the desktop, when given --server', async () => {
  const github = fakeGitHub()

  const { report } = await run(github, { server: SERVER })

  assert.deepEqual(report.refresh, { server: SERVER, newToken: true, error: null })
  const refresh = github.requests.find(r => r.url === `${SERVER}/auth/refresh`)
  assert.equal(refresh.origin, 'kiln://app')
  assert.deepEqual(refresh.body, { refreshToken: 'ghr_SECRET' })
})

test('writes no token, no device code and no refresh token to the log or the report', async () => {
  const { report, log } = await run(fakeGitHub(), { server: SERVER, outside: 'acme/private' })

  const output = JSON.stringify(report) + log.join('\n')
  assert.ok(!output.includes('SECRET'), output)
})

test('stops when the user does not approve the app', async () => {
  await assert.rejects(run(fakeGitHub({ denied: true })), /You did not approve Kiln on GitHub./)
})

test('reads the arguments: the client ID is required', () => {
  assert.deepEqual(readArgs(['--client-id', 'Iv23liKilnDev']), {
    clientId: 'Iv23liKilnDev',
    outside: null,
    server: null,
    out: null,
  })
  assert.deepEqual(
    readArgs([
      '--client-id',
      'Iv23liKilnDev',
      '--outside',
      'acme/private',
      '--server',
      `${SERVER}/`,
      '--out',
      'fw1.json',
    ]),
    { clientId: 'Iv23liKilnDev', outside: 'acme/private', server: SERVER, out: 'fw1.json' },
  )
  assert.throws(() => readArgs([]), /Give --client-id: the client ID of the Kiln \(dev\) app/)
  assert.throws(
    () => readArgs(['--client-id', 'x', '--outside', 'acme']),
    /--outside must be owner\/name/,
  )
})
