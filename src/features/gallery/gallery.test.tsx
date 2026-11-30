import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { ALL_NAV, MOBILE_PINNED } from '@/components/navigation/navItems'

const mocks = vi.hoisted(() => ({ fetchGallery: vi.fn() }))
vi.mock('@/services/gallery', async (orig) => ({ ...(await orig<typeof import('@/services/gallery')>()), fetchGallery: mocks.fetchGallery }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: { base_currency: 'USD' } }) }))
vi.mock('@/services/dashboard', () => ({
  fetchRecentReflections: vi.fn(async () => []),
  fetchRecentTrades: vi.fn(async () => []),
  fetchTradesInRange: vi.fn(async () => []),
  fetchWeeklyPlan: vi.fn(async () => null),
}))

import { OverviewPage } from '@/features/dashboard/OverviewPage'
import { slidePictures } from '@/services/gallery'
import { ScreenshotsPage } from './ScreenshotsPage'

const slide = { source: 'import', id: 's1:0', storage_path: 'u1/imp1/slides/007-1.png', caption: 'GBP short', created_at: '', importId: 'imp1', slideNumber: 7, url: 'blob:y' }
const image = { source: 'trade', id: 'i1', trade_id: 't1', storage_path: 'u1/t1/a.png', stage: 'entry', caption: null, position: 0, mime_type: 'image/png', size_bytes: 1, width: 1, height: 1, source_slide_id: null, created_at: '', url: 'blob:x', trade: { id: 't1', pair: 'NDX100', trade_date: '2026-11-27', direction: 'buy', outcome: 'win' } }

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
})
beforeEach(() => {
  mocks.fetchGallery.mockReset()
  mocks.fetchGallery.mockResolvedValue([image])
})
const show = (el: React.ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>)

it('Overview shows the trade gallery instead of the equity curve', async () => {
  show(<OverviewPage />)
  expect(screen.getByText('Trade gallery')).toBeTruthy()
  expect(screen.queryByText('Equity curve')).toBeNull()
  expect((await screen.findByRole('link', { name: 'NDX100' })).getAttribute('href')).toBe('/journal/t1')
  expect(document.querySelector('a[href^="/analytics"], a[href^="/mindset"]')).toBeNull()
})

it('Screenshots lists pictures, filters by stage and opens the viewer', async () => {
  show(<ScreenshotsPage />)
  fireEvent.click(await screen.findByRole('button', { name: /View NDX100/ }))
  expect(await screen.findByLabelText('Screenshot viewer')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Filter pictures'), { target: { value: 'exit' } })
  await waitFor(() => expect(mocks.fetchGallery).toHaveBeenLastCalledWith(expect.objectContaining({ filter: 'exit' })))
})

it('shows an empty state and errors', async () => {
  mocks.fetchGallery.mockResolvedValue([])
  const { unmount } = show(<ScreenshotsPage />)
  expect(await screen.findByText('No pictures yet')).toBeTruthy()
  unmount()
  mocks.fetchGallery.mockRejectedValue(new Error('boom'))
  show(<ScreenshotsPage />)
  expect(await screen.findByText(/boom/)).toBeTruthy()
})

it('shows PowerPoint pictures and links to their import', async () => {
  mocks.fetchGallery.mockResolvedValue([slide, image])
  show(<ScreenshotsPage />)
  expect((await screen.findByRole('link', { name: 'Slide 7' })).getAttribute('href')).toBe('/journal/import/imp1')
  expect(screen.getByRole('link', { name: 'NDX100' })).toBeTruthy()
})

it('leaves out slides whose pictures are already on a trade', () => {
  const ref = (p: string) => ({ storage_path: p, mime_type: 'image/png', width: 1, height: 1, box: null, name: p })
  const row = (id: string, n: number, images: ReturnType<typeof ref>[]) => ({ id, import_id: 'imp1', slide_number: n, title: null, images, created_at: '' })
  const out = slidePictures([row('a', 3, [ref('a1'), ref('a2')]), row('b', 2, [ref('b1')]), row('c', 1, [])], new Set(['b']))
  expect(out.map((p) => p.storage_path)).toEqual(['a1', 'a2'])
  expect(new Set(out.map((p) => p.id)).size).toBe(2)
})

it('removed tabs are gone and the mobile bar stays full', () => {
  const tos = ALL_NAV.map((n) => n.to)
  expect(tos).toContain('/screenshots')
  expect(tos).toContain('/goals')
  for (const t of ['/analytics', '/mindset']) expect(tos).not.toContain(t)
  expect(MOBILE_PINNED.every((p) => tos.includes(p))).toBe(true)
})
