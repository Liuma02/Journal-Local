import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/contexts/ToastContext'
import type { ImportedFile, Trade } from '@/types/domain'

/* Smoke tests: each page renders real components against mocked services. */

const trade: Trade = {
  id: 't1', user_id: 'u1', client_ref: null, external_source: null, external_account: null, external_id: null, strategy_id: 's1', trade_date: '2026-11-24', entry_time: '09:30:00', exit_date: null, exit_time: '11:00:00',
  duration_minutes: 90, pair: 'EURUSD', session: 'london', direction: 'buy', entry_price: 1.1, stop_loss: 1.095, take_profit: 1.11, position_size: 0.5,
  risk_percent: 1, risk_amount: 100, planned_rr: 2, outcome: 'win', exit_price: 1.11, pnl: 200, fees: 3, result_r: 2, emotional_state: 'Calm',
  rule_adherence: 'followed', analysis: 'Clean break and retest', lessons: 'Wait for the close', tags: ['A+'], source_import_id: 'imp1',
  created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z',
}

const mocks = vi.hoisted(() => ({
  listTrades: vi.fn(),
  createTrade: vi.fn(),
  commitSlide: vi.fn(),
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, profile: { base_currency: 'USD' } }),
}))
vi.mock('@/services/trades', async (orig) => ({
  ...(await orig<typeof import('@/services/trades')>()),
  listTrades: mocks.listTrades,
  getTrade: vi.fn(async (id: string) => (id === 't1' ? trade : null)),
  createTrade: mocks.createTrade,
  updateTrade: vi.fn(async () => trade),
  deleteTrade: vi.fn(),
  listStrategies: vi.fn(async () => [{ id: 's1', name: 'Break & retest', is_archived: false }]),
  listTradedPairs: vi.fn(async () => ['EURUSD']),
}))
vi.mock('@/services/screenshots', async (orig) => ({
  ...(await orig<typeof import('@/services/screenshots')>()),
  listTradeImages: vi.fn(async () => [
    { id: 'i1', trade_id: 't1', storage_path: 'u1/t1/a.png', stage: 'entry', caption: 'Entry', position: 0, mime_type: 'image/png', size_bytes: 10, width: 1, height: 1, source_slide_id: null, created_at: '', url: 'blob:x' },
  ]),
}))
vi.mock('@/services/notes', () => ({
  listTradeNotes: vi.fn(async () => [{ id: 'n1', trade_id: 't1', body: 'Revisited on the weekly', created_at: '2026-11-25T08:00:00Z', updated_at: '2026-11-25T08:00:00Z' }]),
  addTradeNote: vi.fn(),
  updateTradeNote: vi.fn(),
  deleteTradeNote: vi.fn(),
}))
const importFile: ImportedFile = { id: 'imp1', original_name: 'Trading Journal.pptx', storage_path: 'u1/imp1/original.pptx', size_bytes: 2048, sha256: null, slide_count: 2, slide_aspect: 1.7778, status: 'ready', error_message: null, created_at: '2026-11-26T00:00:00Z' }
vi.mock('@/services/imports', async (orig) => ({
  ...(await orig<typeof import('@/services/imports')>()),
  listImports: vi.fn(async () => [{ ...importFile, reviewed: 0 }]),
  getImport: vi.fn(async () => ({
    file: importFile,
    slides: [
      { id: 'sl1', import_id: 'imp1', slide_number: 1, title: 'Weekly Chart Reviews and Logs', body_text: 'June 10,2023 Price Action Logs', notes_text: null, images: [], trade_id: null, status: 'pending' },
      { id: 'sl2', import_id: 'imp1', slide_number: 2, title: 'GBP/USD short London', body_text: 'Stopped out -1R', notes_text: 'Too early', images: [{ storage_path: 'u1/imp1/slides/002-1.png', mime_type: 'image/png', width: 10, height: 10, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, name: 'image1.png', url: 'blob:y' }], trade_id: null, status: 'pending' },
    ],
  })),
  commitSlide: mocks.commitSlide,
}))

const { JournalPage } = await import('./JournalPage')
const { TradeDetailPage } = await import('./TradeDetailPage')
const { TradeFormPage } = await import('./TradeFormPage')
const { ImportsPage } = await import('@/features/imports/ImportsPage')
const { ImportReviewPage } = await import('@/features/imports/ImportReviewPage')

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/journal/new" element={<TradeFormPage />} />
          <Route path="/journal/import" element={<ImportsPage />} />
          <Route path="/journal/import/:id" element={<ImportReviewPage />} />
          <Route path="/journal/:id" element={<TradeDetailPage />} />
          <Route path="/journal/:id/edit" element={<TradeFormPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

beforeEach(() => {
  mocks.listTrades.mockReset()
  mocks.createTrade.mockReset()
  mocks.commitSlide.mockReset()
})

describe('journal pages', () => {
  it('lists trades with strategy names and pagination', async () => {
    mocks.listTrades.mockResolvedValue({ rows: [trade], total: 1 })
    renderAt('/journal')
    expect((await screen.findAllByText('EURUSD')).length).toBeGreaterThan(0)
    expect(await screen.findAllByText('Break & retest')).not.toHaveLength(0)
    expect(screen.getByText(/1–1 of 1 trade/)).toBeInTheDocument()
  })

  it('shows the empty state with both entry points', async () => {
    mocks.listTrades.mockResolvedValue({ rows: [], total: 0 })
    renderAt('/journal')
    expect(await screen.findByText('No trades yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import from PowerPoint/ })).toBeInTheDocument()
  })

  it('passes URL filters to the query', async () => {
    mocks.listTrades.mockResolvedValue({ rows: [], total: 0 })
    renderAt('/journal?outcome=loss&pair=GBPJPY&sort=r_asc')
    await screen.findByText('No trades match these filters')
    expect(mocks.listTrades).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'loss', pair: 'GBPJPY', sort: 'r_asc' }), 0, 25)
  })

  it('shows trade detail with plan vs result, screenshots and notes', async () => {
    renderAt('/journal/t1')
    expect(await screen.findByRole('heading', { name: 'EURUSD' })).toBeInTheDocument()
    expect(screen.getByText('1:2')).toBeInTheDocument()
    expect(screen.getByText('+2.00R')).toBeInTheDocument()
    expect(screen.getByText('1h 30m')).toBeInTheDocument()
    expect(await screen.findByText('Revisited on the weekly')).toBeInTheDocument()
    expect(await screen.findByLabelText('Caption')).toHaveValue('Entry')
    expect(screen.getByRole('button', { name: 'Open screenshot 1' })).toBeInTheDocument()
    expect(screen.getByText(/Created from a PowerPoint import/)).toBeInTheDocument()
  })

  it('validates and saves a new trade with derived values', async () => {
    mocks.createTrade.mockResolvedValue(trade)
    renderAt('/journal/new')
    const save = await screen.findByRole('button', { name: 'Save trade' })
    fireEvent.click(save)
    expect(await screen.findByText('Enter the currency pair.')).toBeInTheDocument()
    expect(mocks.createTrade).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Currency pair *'), { target: { value: 'gbp/usd' } })
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '1.25' } })
    fireEvent.change(screen.getByLabelText('Stop-loss'), { target: { value: '1.245' } })
    fireEvent.change(screen.getByLabelText('Take-profit'), { target: { value: '1.265' } })
    expect(screen.getByText('Will be saved as 1:3 (from your levels)')).toBeInTheDocument()
    fireEvent.click(save)
    await waitFor(() => expect(mocks.createTrade).toHaveBeenCalledTimes(1))
    expect(mocks.createTrade.mock.calls[0][0]).toMatchObject({ pair: 'GBPUSD', planned_rr: 3, direction: 'buy', source_import_id: null })
    expect(mocks.createTrade.mock.calls[0][0].client_ref).toMatch(/[0-9a-f-]{36}/)
  })

  it('loads an existing trade into the edit form', async () => {
    renderAt('/journal/t1/edit')
    expect(await screen.findByDisplayValue('Clean break and retest')).toBeInTheDocument()
    expect(screen.getByLabelText('Currency pair *')).toHaveValue('EURUSD')
  })
})

describe('import pages', () => {
  it('lists imports with review progress', async () => {
    renderAt('/journal/import')
    expect(await screen.findByText('Trading Journal.pptx')).toBeInTheDocument()
    expect(screen.getByText(/0\/2 slides reviewed/)).toBeInTheDocument()
  })

  it('reviews a slide: detection pre-fills an editable trade and saving commits it', async () => {
    mocks.commitSlide.mockResolvedValue({ tradeIds: ['new1'], warnings: [], attached: 1 })
    renderAt('/journal/import/imp1')
    // Opens on the first pending slide; offers to skip text-only slides in bulk.
    expect(await screen.findByRole('button', { name: /Skip 1 without screenshots/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByText('pair GBPUSD')).toBeInTheDocument()
    expect(screen.getByText('date 2023-06-10 (from an earlier slide)')).toBeInTheDocument()
    expect(screen.getByLabelText('Currency pair *')).toHaveValue('GBPUSD')
    expect(screen.getByLabelText('Trade date *')).toHaveValue('2023-06-10')
    expect(screen.getByLabelText('Outcome')).toHaveValue('loss')

    fireEvent.click(screen.getByRole('button', { name: 'Save to journal' }))
    await waitFor(() => expect(mocks.commitSlide).toHaveBeenCalledTimes(1))
    const [importId, slide, decision] = mocks.commitSlide.mock.calls[0]
    expect(importId).toBe('imp1')
    expect(slide.id).toBe('sl2')
    expect(decision.kind).toBe('new')
    expect(decision.drafts[0].input).toMatchObject({ pair: 'GBPUSD', direction: 'sell', outcome: 'loss', result_r: -1, session: 'london', trade_date: '2023-06-10' })
    expect(decision.drafts[0].images).toHaveLength(1)
  })
})
