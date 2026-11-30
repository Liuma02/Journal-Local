import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DistributionBucket, EquityPoint, GroupPerformance } from '@/features/analytics/metrics'
import { formatDateShort } from '@/utils/dates'

export type Unit = 'money' | 'r'

const axis = { stroke: 'var(--tj-subtle)', fontSize: 11, tickLine: false, axisLine: false }
const tooltipStyle = {
  contentStyle: {
    background: 'var(--tj-surface-solid)',
    border: '1px solid var(--tj-border-strong)',
    borderRadius: 14,
    fontSize: 12,
    color: 'var(--tj-text)',
  },
  labelStyle: { color: 'var(--tj-muted)' },
  cursor: { stroke: 'var(--tj-border-strong)', fill: 'var(--tj-surface)' },
}

function fmt(unit: Unit, currency: string) {
  return (v: number) =>
    unit === 'r'
      ? `${v > 0 ? '+' : ''}${v.toFixed(2)}R`
      : new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(v)
}

export function EquityCurveChart({ data, unit, currency }: { data: EquityPoint[]; unit: Unit; currency: string }) {
  const key = unit === 'r' ? 'equityR' : 'equity'
  const f = fmt(unit, currency)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--tj-accent)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--tj-accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--tj-border)" vertical={false} />
        <XAxis dataKey="index" {...axis} tickFormatter={(i) => `#${i}`} minTickGap={24} />
        <YAxis {...axis} width={62} tickFormatter={f} />
        <ReferenceLine y={0} stroke="var(--tj-border-strong)" />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(_, p) => (p?.[0] ? `Trade #${p[0].payload.index} · ${formatDateShort(p[0].payload.date)}` : '')}
          formatter={(v) => [f(Number(v)), unit === 'r' ? 'Cumulative R' : 'Cumulative P/L']}
        />
        <Area type="monotone" dataKey={key} stroke="var(--tj-accent)" strokeWidth={2} fill="url(#equityFill)" dot={false} activeDot={{ r: 4 }} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function DailyBarChart({ data, unit, currency }: { data: GroupPerformance[]; unit: Unit; currency: string }) {
  const key = unit === 'r' ? 'r' : 'pnl'
  const f = fmt(unit, currency)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--tj-border)" vertical={false} />
        <XAxis dataKey="key" {...axis} tickFormatter={formatDateShort} minTickGap={16} />
        <YAxis {...axis} width={62} tickFormatter={f} />
        <ReferenceLine y={0} stroke="var(--tj-border-strong)" />
        <Tooltip {...tooltipStyle} labelFormatter={(l) => formatDateShort(String(l))} formatter={(v, _n, p) => [f(Number(v)), `${p.payload.trades} trade(s)`]} />
        <Bar dataKey={key} radius={[6, 6, 6, 6]} maxBarSize={28}>
          {data.map((d) => (
            <Cell key={d.key} fill={(unit === 'r' ? d.r : d.pnl) >= 0 ? 'var(--tj-positive)' : 'var(--tj-negative)'} fillOpacity={0.85} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Bars for any grouping (pair, session, strategy, month…) with a caller-supplied label. */
export function GroupBarChart({ data, unit, currency, labelOf }: { data: GroupPerformance[]; unit: Unit; currency: string; labelOf(key: string): string }) {
  const key = unit === 'r' ? 'r' : 'pnl'
  const f = fmt(unit, currency)
  const rows = data.map((d) => ({ ...d, label: labelOf(d.key) }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--tj-border)" vertical={false} />
        <XAxis dataKey="label" {...axis} interval={0} minTickGap={4} tick={{ fontSize: 10 }} />
        <YAxis {...axis} width={62} tickFormatter={f} />
        <ReferenceLine y={0} stroke="var(--tj-border-strong)" />
        <Tooltip {...tooltipStyle} formatter={(v, _n, p) => [f(Number(v)), `${p.payload.trades} closed · ${p.payload.winRate == null ? '—' : Math.round(p.payload.winRate * 100) + '% win'}`]} />
        <Bar dataKey={key} radius={[6, 6, 6, 6]} maxBarSize={36}>
          {rows.map((d) => (
            <Cell key={d.key} fill={(unit === 'r' ? d.r : d.pnl) >= 0 ? 'var(--tj-positive)' : 'var(--tj-negative)'} fillOpacity={0.85} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Count of closed trades per R bucket; losses red, wins green, 0R neutral. */
export function DistributionChart({ data }: { data: DistributionBucket[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--tj-border)" vertical={false} />
        <XAxis dataKey="label" {...axis} interval={0} tick={{ fontSize: 10 }} />
        <YAxis {...axis} width={32} allowDecimals={false} />
        <Tooltip {...tooltipStyle} formatter={(v) => [String(v), 'Trades']} />
        <Bar dataKey="count" radius={[6, 6, 6, 6]} maxBarSize={36}>
          {data.map((d) => (
            <Cell key={d.label} fill={d.max <= 0 && d.min < 0 ? 'var(--tj-negative)' : d.min >= 0 && d.max > 0 ? 'var(--tj-positive)' : 'var(--tj-subtle)'} fillOpacity={0.85} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
