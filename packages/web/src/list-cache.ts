// The cache of the last list of each account (the loading state, work item 4, board Loading B).
// On a repeat visit the last list shows at once from this cache, then Kiln updates it from GitHub.
//
// The cache keeps the GitHub answers of the list query and the restack query, so the list reads
// again through the same strict Millwork values as an answer of GitHub (`loadList` of
// @kiln/stacks). The answers hold the titles, the branches and the repo names of the pull
// requests, so each list is sealed with AES-GCM and a WebCrypto key that no script can export, as
// the refresh token is (token-store.ts). The key is in the same IndexedDB as the lists, so the
// seal does not hide the lists from a person who can read the profile folder of the browser: it
// stops a list that changed, or that moved to the name of another account, from opening (the
// login and the kind are the additional data of the seal). A list older than
// LIST_CACHE_MAX_AGE, or one that does not open, is deleted. Sign-out deletes each list of the
// account (`forget`).
import type { GraphQLAnswer, ListKind } from '@kiln/github'
import type { KeyStore } from './token-store.ts'

/** One GraphQL call of the list and its answer. */
export interface CachedAnswer {
  query: string
  variables: Record<string, unknown>
  answer: GraphQLAnswer<unknown>
}

/** The last list of one account and one kind: the answers of GitHub and their time in ms. */
export interface CachedList {
  at: number
  answers: CachedAnswer[]
}

/** A list older than 7 days does not show: Kiln reads the list again. */
export const LIST_CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000

/** The largest list that the cache keeps, in characters of JSON. A list of 50 pull requests is far less. */
export const LIST_CACHE_MAX_SIZE = 2_000_000

const KINDS: readonly ListKind[] = ['created', 'review-requests', 'inbox']
const KEY = 'key'
/** The logins with a list in the cache, so `sweep` finds each old list. */
const LOGINS = 'logins'
/** The version of the sealed text. A change of the shape changes it, and old lists do not open. */
const VERSION = 1

interface Sealed {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

const nameOf = (login: string, kind: ListKind) => `list:${login}:${kind}`
const sealData = (login: string, kind: ListKind) =>
  new TextEncoder().encode(`kiln-list|v${VERSION}|${login}|${kind}`)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The cached list in the opened text, or null when its shape is not that of a CachedList. */
function readCachedList(value: unknown): CachedList | null {
  if (!isRecord(value) || typeof value['at'] !== 'number' || !Array.isArray(value['answers']))
    return null
  for (const item of value['answers'] as unknown[])
    if (
      !isRecord(item) ||
      typeof item['query'] !== 'string' ||
      !isRecord(item['variables']) ||
      !isRecord(item['answer'])
    )
      return null
  return { at: value['at'], answers: value['answers'] as CachedAnswer[] }
}

export class ListCache {
  readonly #store: KeyStore
  readonly #subtle: SubtleCrypto
  /** The key of the seal, shared by calls that run at the same time on the first visit. */
  #keyPromise: Promise<CryptoKey> | null = null

  constructor(store: KeyStore, subtle: SubtleCrypto = globalThis.crypto.subtle) {
    this.#store = store
    this.#subtle = subtle
  }

  /** Seals the last list of the account. A list that is too large is not kept. */
  async put(login: string, kind: ListKind, list: CachedList): Promise<void> {
    const text = JSON.stringify(list)
    if (text.length > LIST_CACHE_MAX_SIZE) return
    const key = await this.#key()
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
    const data = await this.#subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: sealData(login, kind) },
      key,
      new TextEncoder().encode(text),
    )
    await this.#store.put(nameOf(login, kind), { iv, data } satisfies Sealed)
    const logins = await this.#logins()
    if (!logins.includes(login)) await this.#store.put(LOGINS, [...logins, login])
  }

  /**
   * Deletes each list older than LIST_CACHE_MAX_AGE, of each login, also of a login that does not
   * come back. Kiln runs it at the start.
   */
  async sweep(now: number): Promise<void> {
    for (const login of await this.#logins())
      for (const kind of KINDS) await this.get(login, kind, now)
  }

  /**
   * The last list of the account, or null. `now` is the time in ms: a list older than
   * LIST_CACHE_MAX_AGE is deleted, as is a list that does not open or does not read.
   */
  async get(login: string, kind: ListKind, now: number): Promise<CachedList | null> {
    const name = nameOf(login, kind)
    const sealed = (await this.#store.get(name)) as Sealed | undefined
    const key = await this.#store.get(KEY)
    if (sealed === undefined) return null
    let list: CachedList | null = null
    if (key instanceof CryptoKey && sealed.iv instanceof Uint8Array)
      try {
        const plain = await this.#subtle.decrypt(
          { name: 'AES-GCM', iv: sealed.iv, additionalData: sealData(login, kind) },
          key,
          sealed.data,
        )
        list = readCachedList(JSON.parse(new TextDecoder().decode(plain)))
      } catch {
        list = null
      }
    if (list === null || now - list.at > LIST_CACHE_MAX_AGE || list.at > now + 60_000) {
      await this.#store.delete(name)
      return null
    }
    return list
  }

  /** Deletes each list of the account: Sign out. */
  async forget(login: string): Promise<void> {
    await Promise.all(KINDS.map(kind => this.#store.delete(nameOf(login, kind))))
    const logins = await this.#logins()
    if (logins.includes(login))
      await this.#store.put(
        LOGINS,
        logins.filter(other => other !== login),
      )
  }

  async #logins(): Promise<string[]> {
    const logins = await this.#store.get(LOGINS)
    return Array.isArray(logins) ? logins.filter(login => typeof login === 'string') : []
  }

  #key(): Promise<CryptoKey> {
    this.#keyPromise ??= this.#openKey().catch(error => {
      this.#keyPromise = null
      throw error
    })
    return this.#keyPromise
  }

  async #openKey(): Promise<CryptoKey> {
    const existing = await this.#store.get(KEY)
    if (existing instanceof CryptoKey) return existing
    const key = await this.#subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    await this.#store.put(KEY, key)
    return key
  }
}
