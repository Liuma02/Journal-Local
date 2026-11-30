import { describe, expect, it, vi } from 'vitest'
import { createTrackedFetch, getSyncState } from './syncStatus'

const ok = () => new Response('{}', { status: 200 })

describe('tracked fetch', () => {
  it('retries reads after a network error and reports success', async () => {
    const base = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok())
    const f = createTrackedFetch(base, [0, 0, 0])
    const res = await f('https://x.supabase.co/rest/v1/trades')
    expect(res.status).toBe(200)
    expect(base).toHaveBeenCalledTimes(2)
    expect(getSyncState()).toMatchObject({ inFlight: 0, lastError: null })
  })

  it('never retries writes, and records the failure', async () => {
    const base = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const f = createTrackedFetch(base, [0, 0, 0])
    await expect(f('https://x.supabase.co/rest/v1/trades', { method: 'POST', body: '{}' })).rejects.toThrow()
    expect(base).toHaveBeenCalledTimes(1)
    expect(getSyncState().lastError).toBeTruthy()
    expect(getSyncState().inFlight).toBe(0)
  })

  it('retries reads on server errors, then gives up', async () => {
    const base = vi.fn().mockResolvedValue(new Response('', { status: 503 }))
    const f = createTrackedFetch(base, [0, 0])
    const res = await f('https://x.supabase.co/rest/v1/trades')
    expect(res.status).toBe(503)
    expect(base).toHaveBeenCalledTimes(3)
    expect(getSyncState().lastError).toBe('Server error (503)')
  })
})
