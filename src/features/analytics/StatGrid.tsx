import { cx, GlassCard, Skeleton } from '@/components/ui'
import type { Unit } from '@/components/charts/Charts'
import { formatMoney, formatPercent, formatR, formatRatio, toneOf } from '@/utils/format'
import type { PerformanceSummary } from './metrics'

type Stat = { label: string; value: string; hint?: string; tone?: 'positive' | 'negative' | 'neutral' }

/** Headline statistics. `extended` adds the full Analytics set (averages, expectancy, streaks). */
export function StatGrid({ summary: s, currency, loading, unavailable, extended }: { summary: PerformanceSummary; currency: string; loading: boolean; unavailable: boolean; extended?: boolean }) {
  const stats: Stat[] = [
    { label: 'Net P/L', value: formatMoney(s.netPnl, currency, { sign: true }), hint: formatR(s.totalR), tone: toneOf(s.netPnl) },
    { label: 'Total trades', value: String(s.totalTrades), hint: s.openTrades ? `${s.openTrades} open` : `${s.closedTrades} closed` },
    { label: 'Winning', value: String(s.wins), tone: s.wins ? 'positive' : 'neutral', hint: s.breakevens ? `${s.breakevens} breakeven` : undefined },
    { label: 'Losing', value: String(s.losses), tone: s.losses ? 'negative' : 'neutral' },
    { label: 'Win rate', value: formatPercent(s.winRate), hint: extended ? `loss rate ${formatPercent(s.lossRate)}` : 'of closed trades' },
    { label: 'Profit factor', value: formatRatio(s.profitFactor), hint: 'gross win ÷ gross loss' },
    { label: 'Avg planned R:R', value: s.averagePlannedRR == null ? '—' : `1 : ${s.averagePlannedRR.toFixed(2)}`, hint: `realised ${formatR(s.averageRealisedR)}` },
    {
      label: 'Max drawdown',
      value: s.maxDrawdown ? `−${formatMoney(s.maxDrawdown, currency)}` : formatMoney(0, currency),
      hint: s.maxDrawdownPct != null ? `${formatPercent(s.maxDrawdownPct)} · ${s.maxDrawdownR.toFixed(2)}R` : `${s.maxDrawdownR.toFixed(2)}R`,
      tone: s.maxDrawdown ? 'negative' : 'neutral',
    },
  ]
  if (extended) {
    stats.push(
      { label: 'Average win', value: formatMoney(s.averageWin, currency), hint: formatR(s.averageWinR), tone: s.averageWin ? 'positive' : 'neutral' },
      { label: 'Average loss', value: formatMoney(s.averageLoss, currency), hint: formatR(s.averageLossR), tone: s.averageLoss ? 'negative' : 'neutral' },
      { label: 'Expectancy', value: s.expectancyR == null ? '—' : formatR(s.expectancyR), hint: 'expected R per closed trade', tone: toneOf(s.expectancyR) },
      { label: 'Longest streaks', value: `${s.maxConsecutiveWins}W · ${s.maxConsecutiveLosses}L`, hint: 'consecutive wins · losses' },
    )
  }
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {stats.map((st) => (
        <GlassCard key={st.label} className="p-4">
          <p className="text-xs font-medium text-muted">{st.label}</p>
          {loading ? (
            <Skeleton className="mt-2 h-7 w-24" />
          ) : (
            <p className={cx('tabular mt-1.5 text-xl font-semibold tracking-tight md:text-2xl', unavailable ? 'text-subtle' : st.tone === 'positive' ? 'text-positive' : st.tone === 'negative' ? 'text-negative' : 'text-fg')}>
              {unavailable ? '—' : st.value}
            </p>
          )}
          {st.hint && !loading && !unavailable && <p className="tabular mt-0.5 text-xs text-subtle">{st.hint}</p>}
        </GlassCard>
      ))}
    </div>
  )
}

export function UnitToggle({ unit, onChange }: { unit: Unit; onChange(u: Unit): void }) {
  return (
    <div className="flex rounded-full border border-line bg-surface p-0.5 text-xs" role="group" aria-label="Display unit">
      {(['money', 'r'] as const).map((u) => (
        <button key={u} onClick={() => onChange(u)} aria-pressed={unit === u} className={cx('h-7 rounded-full px-3 font-medium', unit === u ? 'bg-accent/16 text-accent' : 'text-muted hover:text-fg')}>
          {u === 'money' ? 'Money' : 'R'}
        </button>
      ))}
    </div>
  )
}
