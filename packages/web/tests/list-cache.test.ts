// The cache of the last list of each account (the loading state, work item 4, board Loading B).
// On a repeat visit the last list shows at once, then Kiln updates it. The cache keeps the GitHub
// answers of the list, sealed with a WebCrypto key that no script can export, under the login of
// the account. Sign-out deletes the lists of that account.
import { describe, expect, it } from 'vitest'
import { LIST_CACHE_MAX_AGE, ListCache, MemoryKeyStore, type CachedList } from '@kiln/web'

const AT = Date.UTC(2026, 11, 4, 14, 2)

const LIST: CachedList = {
  at: AT,
  answers: [
    {
      query: 'query KilnList { viewer { login } }',
      variables: { search: 'is:pr author:@me' },
      answer: { data: { viewer: { login: 'joegaudet' } }, rateLimit: null },
    },
  ],
}

describe('ListCache: the last list of each account (board Loading B)', () => {
  it('gives back the list of the account and the kind, with its time', async () => {
    const cache = new ListCache(new MemoryKeyStore())
    await cache.put('joegaudet', 'created', LIST)

    expect(await cache.get('joegaudet', 'created', AT + 1000)).toEqual(LIST)
    expect(await cache.get('joegaudet', 'inbox', AT + 1000)).toBe(null)
    expect(await cache.get('octocat', 'created', AT + 1000)).toBe(null)
  })

  it('keeps no title and no repo name in clear text: each list is sealed', async () => {
    const store = new MemoryKeyStore()
    const cache = new ListCache(store)
    await cache.put('joegaudet', 'created', LIST)

    // Each buffer as text: a list that is not sealed shows here.
    const stored = [...store.values.values()].map(value =>
      value instanceof CryptoKey
        ? 'key'
        : JSON.stringify(value, (_k, v) =>
            v instanceof Uint8Array || v instanceof ArrayBuffer ? new TextDecoder().decode(v) : v,
          ),
    )
    expect(store.values.has('list:joegaudet:created')).toBe(true)
    expect(stored.join(' ')).not.toContain('viewer')
    expect(stored.join(' ')).not.toContain('author:@me')
    const key = [...store.values.values()].find(value => value instanceof CryptoKey)
    expect((key as CryptoKey).extractable).toBe(false)
  })

  it('a list sealed for one account does not open for another', async () => {
    const store = new MemoryKeyStore()
    const cache = new ListCache(store)
    await cache.put('joegaudet', 'created', LIST)
    // An entry moved to the name of another account.
    store.values.set('list:octocat:created', store.values.get('list:joegaudet:created'))

    expect(await cache.get('octocat', 'created', AT)).toBe(null)
    expect(store.values.has('list:octocat:created')).toBe(false)
  })

  it('drops a list older than the limit, and a list that does not read', async () => {
    const store = new MemoryKeyStore()
    const cache = new ListCache(store)
    await cache.put('joegaudet', 'created', LIST)

    expect(await cache.get('joegaudet', 'created', AT + LIST_CACHE_MAX_AGE + 1)).toBe(null)
    expect(store.values.has('list:joegaudet:created')).toBe(false)

    store.values.set('list:joegaudet:inbox', { iv: new Uint8Array(12), data: new ArrayBuffer(8) })
    expect(await cache.get('joegaudet', 'inbox', AT)).toBe(null)
    expect(store.values.has('list:joegaudet:inbox')).toBe(false)
  })

  it('forget deletes each list of the account at sign-out, and keeps the lists of others', async () => {
    const store = new MemoryKeyStore()
    const cache = new ListCache(store)
    await cache.put('joegaudet', 'created', LIST)
    await cache.put('joegaudet', 'review-requests', LIST)
    await cache.put('octocat', 'created', LIST)

    await cache.forget('joegaudet')

    expect(await cache.get('joegaudet', 'created', AT)).toBe(null)
    expect(await cache.get('joegaudet', 'review-requests', AT)).toBe(null)
    expect(await cache.get('octocat', 'created', AT)).toEqual(LIST)
  })

  it('refuses a list that is too large, and keeps the list before', async () => {
    const cache = new ListCache(new MemoryKeyStore())
    await cache.put('joegaudet', 'created', LIST)
    const huge: CachedList = {
      at: AT,
      answers: [{ ...LIST.answers[0]!, query: 'x'.repeat(3_000_000) }],
    }

    await cache.put('joegaudet', 'created', huge)

    expect(await cache.get('joegaudet', 'created', AT)).toEqual(LIST)
  })

  it('sweep deletes the old lists of each login, also of a login that does not come back', async () => {
    const store = new MemoryKeyStore()
    const cache = new ListCache(store)
    await cache.put('joegaudet', 'created', LIST)
    await cache.put('octocat', 'inbox', { ...LIST, at: AT + LIST_CACHE_MAX_AGE })

    await cache.sweep(AT + LIST_CACHE_MAX_AGE + 1)

    expect(store.values.has('list:joegaudet:created')).toBe(false)
    expect(store.values.has('list:octocat:inbox')).toBe(true)
  })

  it('two first writes at the same time share one key, so both lists open', async () => {
    const cache = new ListCache(new MemoryKeyStore())
    await Promise.all([
      cache.put('joegaudet', 'created', LIST),
      cache.put('joegaudet', 'inbox', LIST),
    ])

    expect(await cache.get('joegaudet', 'created', AT)).toEqual(LIST)
    expect(await cache.get('joegaudet', 'inbox', AT)).toEqual(LIST)
  })
})
