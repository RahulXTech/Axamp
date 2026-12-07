import { vi } from 'vitest'

export const RESEND = 'https://api.resend.com/'
export const SHEET_URL = 'https://script.google.com/macros/s/TEST-DEPLOYMENT/exec'

/*
 * Fakes outside services by URL prefix:
 *   fakeHttp({ [RESEND]: [{ body: { id: 're_1' } }, …], [SHEET_URL]: [{ body: { ok: true } }] })
 * Each service answers with the next reply in its list (the last one repeats); a reply that is
 * an Error is thrown, like a network failure. Any other URL goes to the guarded fetch from
 * tests/setup.js, so it still fails. → { [prefix]: vi.fn } — calls made to that service only.
 */
export function fakeHttp(routes) {
  const guarded = globalThis.fetch
  const fns = {}
  for (const [prefix, list] of Object.entries(routes)) {
    const replies = [...list]
    const fn = vi.fn(async () => {
      const r = replies.length > 1 ? replies.shift() : replies[0]
      if (r instanceof Error) throw r
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
    })
    fns[prefix] = fn
  }
  vi.stubGlobal('fetch', (input, init) => {
    const url = String(input?.url ?? input)
    const prefix = Object.keys(fns).find((p) => url.startsWith(p))
    return prefix ? fns[prefix](input, init) : guarded(input, init)
  })
  return fns
}

export const bodyOf = (fn, i = 0) => JSON.parse(fn.mock.calls[i][1].body)
export const headersOf = (fn, i = 0) => fn.mock.calls[i][1].headers
