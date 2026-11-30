/**
 * Synchronisation status shared by web, Windows and Android.
 *
 * Every request to Supabase goes through `trackedFetch`, which:
 *  - counts requests in flight (shown as "Syncing…"),
 *  - remembers the last failure (shown as "Sync problem" until a request succeeds),
 *  - retries reads (GET/HEAD) up to 3 times with back-off when the network drops.
 * Writes are never retried automatically: trades carry a client_ref idempotency key and
 * the screens that write offer their own retry, so a retried write can't duplicate data.
 */

export interface SyncState {
  inFlight: number
  lastError: string | null
  lastSuccessAt: number | null
}

let state: SyncState = { inFlight: 0, lastError: null, lastSuccessAt: null }
const listeners = new Set<() => void>()

function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export function subscribeSync(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const getSyncState = () => state

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const isNetworkError = (e: unknown) => e instanceof TypeError || (e as Error)?.name === 'TypeError'

export function createTrackedFetch(base: typeof fetch = (...a) => fetch(...a), delays = [400, 1200, 3000]): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const retryable = method === 'GET' || method === 'HEAD'
    set({ inFlight: state.inFlight + 1 })
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await base(input, init)
          if (res.status >= 500 && retryable && attempt < delays.length) {
            await sleep(delays[attempt])
            continue
          }
          if (res.ok) set({ lastError: null, lastSuccessAt: Date.now() })
          else if (res.status >= 500) set({ lastError: `Server error (${res.status})` })
          return res
        } catch (e) {
          if (init?.signal?.aborted) throw e
          if (retryable && isNetworkError(e) && attempt < delays.length) {
            await sleep(delays[attempt])
            continue
          }
          set({ lastError: typeof navigator !== 'undefined' && !navigator.onLine ? 'You are offline' : 'Could not reach the server' })
          throw e
        }
      }
    } finally {
      set({ inFlight: Math.max(0, state.inFlight - 1) })
    }
  }
}
