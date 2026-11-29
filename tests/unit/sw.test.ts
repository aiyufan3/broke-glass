import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, test } from 'vitest'

// src/sw.js run as the browser runs it: a worker scope with Cache Storage and fetch, here in memory.
const SOURCE = readFileSync(new URL('../../src/sw.js', import.meta.url), 'utf8')
const SCOPE = 'https://example.test/broke-glass/'

type Listener = (event: object) => void

function worker({ online = true, caches: seeded = {} as Record<string, Record<string, string>> } = {}) {
  const stores = new Map(Object.entries(seeded).map(([name, entries]) => [name, new Map(Object.entries(entries))]))
  const url = (input: string | Request) => new URL(typeof input === 'string' ? input : input.url, SCOPE).href
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)!
    return {
      addAll: async (paths: string[]) => { for (const path of paths) entries.set(url(path), `network ${url(path)}`) },
      put: async (request: Request, response: Response) => { entries.set(url(request), await response.text()) },
    }
  }
  const caches = {
    open: async (name: string) => store(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (input: string | Request) => {
      for (const entries of stores.values()) {
        const body = entries.get(url(input))
        if (body !== undefined) return new Response(body)
      }
      return undefined
    },
  }
  const fetched: string[] = []
  const fetch = async (request: Request) => {
    fetched.push(request.url)
    if (!online) throw new TypeError('Failed to fetch')
    return new Response(`network ${request.url}`)
  }
  const listeners = new Map<string, Listener>()
  const self = {
    location: new URL('sw.js', SCOPE),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  runInNewContext(`const CACHE = 'broke-glass-next'\nconst PRECACHE = ['./', 'assets/index-abc.js']\n${SOURCE}`, { self, caches, fetch, URL })

  async function dispatch(type: string, request?: Request) {
    const pending: Promise<unknown>[] = []
    let response: Promise<Response> | undefined
    listeners.get(type)!({ request, waitUntil: (promise: Promise<unknown>) => pending.push(promise), respondWith: (promise: Promise<Response>) => { response = promise } })
    const body = response && await (await response)?.text()
    await Promise.all(pending)
    return body
  }
  return { stores, fetched, dispatch }
}

// The Request constructor refuses mode 'navigate'; only a browser makes one. These are the fields the worker reads.
const navigation = (path = '') => ({ url: SCOPE + path, method: 'GET', mode: 'navigate' }) as Request

describe('the offline shell', () => {
  test('install caches the page and its build; activate drops every other cache', async () => {
    const sw = worker({ caches: { 'broke-glass-old': { [`${SCOPE}assets/index-old.js`]: 'old' } } })
    await sw.dispatch('install')
    expect([...sw.stores.get('broke-glass-next')!.keys()]).toEqual([SCOPE, `${SCOPE}assets/index-abc.js`])
    await sw.dispatch('activate')
    expect([...sw.stores.keys()]).toEqual(['broke-glass-next'])
  })

  test('the page comes from the network while online and from the cache offline', async () => {
    const online = worker({ caches: { 'broke-glass-next': { [SCOPE]: 'cached page' } } })
    expect(await online.dispatch('fetch', navigation())).toBe(`network ${SCOPE}`)
    const offline = worker({ online: false, caches: { 'broke-glass-next': { [SCOPE]: 'cached page' } } })
    expect(await offline.dispatch('fetch', navigation('?from=homescreen'))).toBe('cached page')
  })

  test('assets come from the cache first, and a miss is fetched once and kept', async () => {
    const sw = worker({ caches: { 'broke-glass-next': { [`${SCOPE}assets/index-abc.js`]: 'cached script' } } })
    expect(await sw.dispatch('fetch', new Request(`${SCOPE}assets/index-abc.js`))).toBe('cached script')
    const font = new Request(`${SCOPE}assets/inter-latin.woff2`)
    expect(await sw.dispatch('fetch', font)).toBe(`network ${font.url}`)
    expect(await sw.dispatch('fetch', font)).toBe(`network ${font.url}`)
    expect(sw.fetched).toEqual([font.url])
  })

  test('other origins and other methods are left to the browser', async () => {
    const sw = worker()
    expect(await sw.dispatch('fetch', new Request('https://elsewhere.test/a.js'))).toBeUndefined()
    expect(await sw.dispatch('fetch', new Request(`${SCOPE}assets/a.js`, { method: 'POST' }))).toBeUndefined()
    expect(sw.fetched).toEqual([])
  })
})
