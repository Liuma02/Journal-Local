import { aggregateDays, adherenceScore, monthGrid } from '@/features/calendar/calendarModel'
import { weeklyProgress, type GoalProgress } from '@/features/goals/goalsModel'
import { breakdown, DIMENSION_LABELS, equityCurve, rDistribution, summarise, type Dimension } from '@/features/analytics/metrics'
import { labelFor } from '@/features/analytics/labels'
import { byCategory, mistakeTotals, monthlyCounts, recurring } from '@/features/mistakes/mistakesModel'
import { disciplineScore, emotionAverages, emotionOutcomes, flagCounts, flagOutcomes, LEVELS } from '@/features/mindset/psychologyModel'
import { ADHERENCE_LABELS, BEHAVIOUR_FLAGS, EMOTION_LABELS, EMOTIONS, FLAG_LABELS, OUTCOME_LABELS, PHASE_LABELS, SESSION_LABELS, STAGE_LABELS, type Trade } from '@/types/domain'
import { addDays, parseISODate, toISODate } from '@/utils/dates'
import type { ReportData } from './reportData'
import type { Block, ReportCategory, ReportDoc, ReportOptions, ReportSection } from './reportTypes'

/* ---------- Catalogue (shown before any data is loaded) ---------- */

export interface CategoryInfo {
  title: string
  description: string
  /** Default date range preset; null for reports without a period. */
  period: 'day' | 'week' | 'month' | 'quarter' | 'year' | null
  sections: { id: string; title: string }[]
  screenshots?: boolean
}

export const CATEGORY_INFO: Record<ReportCategory, CategoryInfo> = {
  trade: {
    title: 'Trade Reports',
    description: 'Every trade in the period with plan, result, analysis and optional screenshots.',
    period: 'month',
    screenshots: true,
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'trades', title: 'Trade list' },
      { id: 'details', title: 'Trade analysis and lessons' },
      { id: 'screenshots', title: 'Screenshots' },
    ],
  },
  daily: {
    title: 'Daily Reports',
    description: 'A day (or several) with trades, daily plan, checklist and reflection.',
    period: 'day',
    screenshots: true,
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'days', title: 'Day by day' },
      { id: 'trades', title: 'Trades' },
      { id: 'plans', title: 'Daily plans and reflections' },
      { id: 'screenshots', title: 'Screenshots' },
    ],
  },
  weekly: {
    title: 'Weekly Reports',
    description: 'The week against its targets, day by day, with the weekly review.',
    period: 'week',
    screenshots: true,
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'targets', title: 'Targets and progress' },
      { id: 'days', title: 'Day by day' },
      { id: 'trades', title: 'Trades' },
      { id: 'review', title: 'Weekly review' },
      { id: 'screenshots', title: 'Screenshots' },
    ],
  },
  monthly: periodInfo('Monthly Reports', 'A month of trading: results, equity, pairs, sessions and strategies.', 'month'),
  quarterly: periodInfo('Quarterly Reports', 'Three months compared month by month.', 'quarter'),
  yearly: periodInfo('Yearly Reports', 'The full year, month by month.', 'year'),
  analytics: {
    title: 'Analytics Reports',
    description: 'All performance statistics and breakdowns for the period.',
    period: 'year',
    sections: [
      { id: 'summary', title: 'Performance statistics' },
      { id: 'equity', title: 'Equity curve' },
      { id: 'distribution', title: 'Win/loss distribution' },
      ...(['pair', 'session', 'strategy', 'month', 'weekday', 'direction', 'adherence'] as Dimension[]).map((d) => ({ id: `by_${d}`, title: `By ${DIMENSION_LABELS[d].toLowerCase()}` })),
    ],
  },
  psychology: {
    title: 'Psychology Reports',
    description: 'Emotional state, discipline, behaviour flags and how they relate to results.',
    period: 'month',
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'averages', title: 'Average emotional state' },
      { id: 'outcomes', title: 'Emotions vs results' },
      { id: 'flags', title: 'Behaviour patterns' },
      { id: 'entries', title: 'Journal entries' },
    ],
  },
  goals: {
    title: 'Goals Reports',
    description: 'Weekly targets, progress against them, and weekly reviews.',
    period: 'quarter',
    sections: [
      { id: 'overview', title: 'Weeks overview' },
      { id: 'progress', title: 'Progress against targets' },
      { id: 'reviews', title: 'Weekly reviews' },
    ],
  },
  strategy: {
    title: 'Strategy Reports',
    description: 'Each documented strategy with its rules and measured performance.',
    period: 'year',
    sections: [
      { id: 'comparison', title: 'Strategy comparison' },
      { id: 'details', title: 'Strategy details' },
      { id: 'examples', title: 'Example screenshots' },
    ],
  },
  mistake: {
    title: 'Mistake Reports',
    description: 'Mistake frequency, cost, recurring patterns and the full log.',
    period: 'quarter',
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'categories', title: 'By category' },
      { id: 'recurring', title: 'Recurring mistakes' },
      { id: 'monthly', title: 'Per month' },
      { id: 'log', title: 'Mistake log' },
    ],
  },
  screenshot: {
    title: 'Screenshot Reports',
    description: 'Chart screenshots for the period, grouped by trade with stage and caption.',
    period: 'month',
    screenshots: true,
    sections: [
      { id: 'index', title: 'Index' },
      { id: 'screenshots', title: 'Screenshots' },
    ],
  },
  calendar: {
    title: 'Calendar Reports',
    description: 'Month calendars with daily P/L, trades and rule adherence.',
    period: 'month',
    sections: [
      { id: 'months', title: 'Month calendars' },
      { id: 'days', title: 'Trading days' },
      { id: 'notes', title: 'Day notes' },
    ],
  },
  complete: {
    title: 'Complete Journal Reports',
    description: 'One document combining the categories you choose.',
    period: 'year',
    screenshots: true,
    sections: [],
  },
  backup: {
    title: 'Backup and Archive Reports',
    description: 'Create, download and restore full backups, and report what an archive contains.',
    period: null,
    sections: [{ id: 'contents', title: 'Archive contents' }],
  },
}

function periodInfo(title: string, description: string, period: 'month' | 'quarter' | 'year'): CategoryInfo {
  return {
    title,
    description,
    period,
    screenshots: true,
    sections: [
      { id: 'summary', title: 'Summary' },
      { id: 'equity', title: 'Equity curve' },
      { id: 'periods', title: period === 'month' ? 'Daily results' : 'Monthly results' },
      { id: 'pairs', title: 'By currency pair' },
      { id: 'sessions', title: 'By session' },
      { id: 'strategies', title: 'By strategy' },
      { id: 'trades', title: 'Trades' },
      { id: 'screenshots', title: 'Screenshots' },
    ],
  }
}

/** Categories a Complete Journal can combine. */
export const COMBINABLE: ReportCategory[] = ['trade', 'monthly', 'analytics', 'psychology', 'goals', 'strategy', 'mistake', 'calendar', 'screenshot']

/* ---------- Shared blocks ---------- */

const fmtDate = (iso: string) => parseISODate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const strategyName = (d: ReportData, id: string | null) => (id ? (d.strategies.find((s) => s.id === id)?.name ?? 'Deleted strategy') : '')

function summaryBlock(trades: Trade[], d: ReportData): Block {
  const s = summarise(trades, d.startingBalance)
  return {
    type: 'kv',
    items: [
      { label: 'Net P/L', value: s.netPnl, format: 'money', tone: s.netPnl > 0 ? 'positive' : s.netPnl < 0 ? 'negative' : undefined },
      { label: 'Net R', value: s.totalR, format: 'r', tone: s.totalR > 0 ? 'positive' : s.totalR < 0 ? 'negative' : undefined },
      { label: 'Trades', value: s.totalTrades, format: 'number' },
      { label: 'Closed', value: s.closedTrades, format: 'number' },
      { label: 'Wins / losses', value: `${s.wins} / ${s.losses}${s.breakevens ? ` (+${s.breakevens} BE)` : ''}` },
      { label: 'Win rate', value: s.winRate, format: 'percent' },
      { label: 'Profit factor', value: s.profitFactor == null ? null : s.profitFactor === Infinity ? '∞' : Math.round(s.profitFactor * 100) / 100, format: 'number' },
      { label: 'Expectancy', value: s.expectancyR == null ? null : Math.round(s.expectancyR * 100) / 100, format: 'r' },
      { label: 'Average win', value: s.averageWin == null ? null : Math.round(s.averageWin * 100) / 100, format: 'money' },
      { label: 'Average loss', value: s.averageLoss == null ? null : Math.round(s.averageLoss * 100) / 100, format: 'money' },
      { label: 'Max drawdown', value: s.maxDrawdown ? -s.maxDrawdown : 0, format: 'money' },
      { label: 'Streaks (W / L)', value: `${s.maxConsecutiveWins} / ${s.maxConsecutiveLosses}` },
      { label: 'Rule adherence', value: (() => { const a = adherenceScore(trades.map((t) => t.rule_adherence)); return a == null ? null : a / 100 })(), format: 'percent' },
      { label: 'Avg planned R:R', value: s.averagePlannedRR == null ? null : `1:${s.averagePlannedRR.toFixed(2)}` },
    ],
  }
}

function tradesTable(trades: Trade[], d: ReportData, name = 'Trades'): Block {
  return {
    type: 'table',
    name,
    emptyText: 'No trades in this period.',
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'time', label: 'Time' },
      { key: 'pair', label: 'Pair' },
      { key: 'dir', label: 'Dir' },
      { key: 'session', label: 'Session' },
      { key: 'strategy', label: 'Strategy' },
      { key: 'entry', label: 'Entry', format: 'price', pairKey: 'pair' },
      { key: 'sl', label: 'Stop', format: 'price', pairKey: 'pair' },
      { key: 'tp', label: 'Target', format: 'price', pairKey: 'pair' },
      { key: 'rr', label: 'Plan R:R', format: 'number' },
      { key: 'outcome', label: 'Outcome' },
      { key: 'pnl', label: 'P/L', format: 'money', total: true },
      { key: 'r', label: 'R', format: 'r', total: true },
      { key: 'rules', label: 'Rules' },
    ],
    rows: trades.map((t) => ({
      date: t.trade_date,
      time: t.entry_time?.slice(0, 5) ?? '',
      pair: t.pair,
      dir: t.direction === 'buy' ? 'Buy' : 'Sell',
      session: t.session ? SESSION_LABELS[t.session] : '',
      strategy: strategyName(d, t.strategy_id),
      entry: t.entry_price,
      sl: t.stop_loss,
      tp: t.take_profit,
      rr: t.planned_rr,
      outcome: OUTCOME_LABELS[t.outcome],
      pnl: t.outcome === 'open' || t.outcome === 'cancelled' ? null : t.pnl,
      r: t.outcome === 'open' || t.outcome === 'cancelled' ? null : t.result_r,
      rules: t.rule_adherence ? ADHERENCE_LABELS[t.rule_adherence] : '',
    })),
  }
}

function equityChart(trades: Trade[]): Block {
  const curve = equityCurve(trades)
  return { type: 'chart', kind: 'line', title: 'Cumulative R (closed trades)', unit: 'r', labels: curve.map((p) => `#${p.index}`), values: curve.map((p) => p.equityR) }
}

function breakdownBlocks(trades: Trade[], d: ReportData, dim: Dimension, withChart = true): Block[] {
  const rows = breakdown(trades, dim)
  const label = (k: string) => labelFor(dim, k, d.strategies)
  const blocks: Block[] = []
  if (withChart && rows.length) blocks.push({ type: 'chart', kind: 'bar', title: `Net R by ${DIMENSION_LABELS[dim].toLowerCase()}`, unit: 'r', labels: rows.map((g) => label(g.key)), values: rows.map((g) => g.r) })
  blocks.push({
    type: 'table',
    name: DIMENSION_LABELS[dim],
    emptyText: 'No closed trades.',
    columns: [
      { key: 'group', label: DIMENSION_LABELS[dim] },
      { key: 'trades', label: 'Closed', format: 'number', total: true },
      { key: 'wins', label: 'Wins', format: 'number', total: true },
      { key: 'losses', label: 'Losses', format: 'number', total: true },
      { key: 'winRate', label: 'Win rate', format: 'percent' },
      { key: 'pnl', label: 'Net P/L', format: 'money', total: true },
      { key: 'r', label: 'Net R', format: 'r', total: true },
      { key: 'avgR', label: 'Avg R', format: 'r' },
    ],
    rows: rows.map((g) => ({ group: label(g.key), trades: g.trades, wins: g.wins, losses: g.losses, winRate: g.winRate, pnl: g.pnl, r: g.r, avgR: g.avgR })),
  })
  return blocks
}

function screenshotsBlock(trades: Trade[], d: ReportData): Block[] {
  const blocks: Block[] = []
  for (const t of trades) {
    const imgs = d.images[t.id] ?? []
    if (!imgs.length) continue
    blocks.push({
      type: 'images',
      items: imgs.map((i) => ({
        url: i.url,
        width: i.width ?? undefined,
        height: i.height ?? undefined,
        caption: `${fmtDate(t.trade_date)} · ${t.pair} ${t.direction} · ${STAGE_LABELS[i.stage]}${i.caption ? ` · ${i.caption}` : ''}`,
      })),
    })
  }
  if (!blocks.length) blocks.push({ type: 'text', items: [{ body: 'No screenshots attached to trades in this period.' }] })
  return blocks
}

function dayTable(trades: Trade[]): Block {
  const days = [...aggregateDays(trades).values()].sort((a, b) => a.date.localeCompare(b.date))
  return {
    type: 'table',
    name: 'Days',
    emptyText: 'No trading days in this period.',
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'trades', label: 'Trades', format: 'number', total: true },
      { key: 'wins', label: 'Wins', format: 'number', total: true },
      { key: 'losses', label: 'Losses', format: 'number', total: true },
      { key: 'pnl', label: 'P/L', format: 'money', total: true },
      { key: 'r', label: 'R', format: 'r', total: true },
      { key: 'rules', label: 'Rule adherence', format: 'percent' },
    ],
    rows: days.map((x) => ({ date: x.date, trades: x.trades, wins: x.wins, losses: x.losses, pnl: x.pnl, r: x.r, rules: x.adherence == null ? null : x.adherence / 100 })),
  }
}

function dayChart(trades: Trade[]): Block {
  const days = [...aggregateDays(trades).values()].filter((x) => x.result != null).sort((a, b) => a.date.localeCompare(b.date))
  return { type: 'chart', kind: 'bar', title: 'Net R per day', unit: 'r', labels: days.map((x) => parseISODate(x.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })), values: days.map((x) => x.r) }
}

const GOAL_STATUS: Record<GoalProgress['status'], string> = { met: 'Met', on_track: 'In progress', behind: 'Behind', breached: 'Breached', within: 'Within limit', no_data: 'No trades yet' }
const goalLabel = (g: GoalProgress) => (g.label.includes('(') ? g.label : `${g.label}${g.unit === 'percent' ? ' (%)' : g.unit === 'money' ? ' (money)' : ''}`)

/* ---------- Category builders ---------- */

type Built = { id: string; title: string; blocks: Block[] }[]

function tradeReport(d: ReportData, o: ReportOptions): Built {
  return [
    { id: 'summary', title: 'Summary', blocks: [summaryBlock(d.trades, d)] },
    { id: 'trades', title: 'Trade list', blocks: [tradesTable(d.trades, d)] },
    {
      id: 'details',
      title: 'Trade analysis and lessons',
      blocks: [
        {
          type: 'text',
          items: d.trades
            .filter((t) => t.analysis || t.lessons || (o.includeNotes && d.notes[t.id]?.length))
            .map((t) => ({
              heading: `${fmtDate(t.trade_date)} · ${t.pair} ${t.direction} · ${OUTCOME_LABELS[t.outcome]}${t.result_r != null ? ` · ${t.result_r > 0 ? '+' : ''}${t.result_r}R` : ''}`,
              body: [
                t.analysis && `Analysis: ${t.analysis}`,
                t.lessons && `Lessons: ${t.lessons}`,
                t.emotional_state && `Emotional state: ${t.emotional_state}`,
                ...(o.includeNotes ? (d.notes[t.id] ?? []).map((n) => `Note (${new Date(n.created_at).toLocaleDateString()}): ${n.body}`) : []),
              ]
                .filter(Boolean)
                .join('\n'),
            })),
        },
      ],
    },
    { id: 'screenshots', title: 'Screenshots', blocks: o.includeScreenshots ? screenshotsBlock(d.trades, d) : [] },
  ]
}

function dailyReport(d: ReportData, o: ReportOptions): Built {
  return [
    { id: 'summary', title: 'Summary', blocks: [summaryBlock(d.trades, d)] },
    { id: 'days', title: 'Day by day', blocks: [dayTable(d.trades)] },
    { id: 'trades', title: 'Trades', blocks: [tradesTable(d.trades, d)] },
    {
      id: 'plans',
      title: 'Daily plans and reflections',
      blocks: [
        {
          type: 'text',
          items: d.days.map((p) => ({
            heading: fmtDate(p.review_date),
            body: [
              p.objectives && `Objectives: ${p.objectives}`,
              p.checklist.length && `Checklist (${p.checklist.filter((c) => c.done).length}/${p.checklist.length}): ${p.checklist.map((c) => `${c.done ? '✓' : '✗'} ${c.text}`).join('; ')}`,
              p.preparation && `Preparation: ${p.preparation}`,
              p.session_plan && `Session plan: ${p.session_plan}`,
              p.reflection && `Reflection: ${p.reflection}`,
              ...d.calendar.filter((c) => c.calendar_date === p.review_date && c.note).map((c) => `Day note: ${c.note}`),
            ]
              .filter(Boolean)
              .join('\n'),
          })),
        },
      ],
    },
    { id: 'screenshots', title: 'Screenshots', blocks: o.includeScreenshots ? screenshotsBlock(d.trades, d) : [] },
  ]
}

function weeklyReport(d: ReportData, o: ReportOptions): Built {
  const plan = d.plans.find((p) => p.week_start >= d.range.from && p.week_start <= d.range.to) ?? d.plans[0] ?? null
  const goals = plan ? weeklyProgress(plan, d.trades) : []
  const best = plan?.review_best_trade_id ? d.trades.find((t) => t.id === plan.review_best_trade_id) : null
  const worst = plan?.review_worst_trade_id ? d.trades.find((t) => t.id === plan.review_worst_trade_id) : null
  const tl = (t: Trade | null | undefined) => (t ? `${fmtDate(t.trade_date)} ${t.pair} ${t.direction} (${t.result_r ?? '—'}R)` : '')
  return [
    { id: 'summary', title: 'Summary', blocks: [summaryBlock(d.trades, d)] },
    {
      id: 'targets',
      title: 'Targets and progress',
      blocks: plan
        ? [
            {
              type: 'table',
              name: 'Targets',
              columns: [
                { key: 'goal', label: 'Target' },
                { key: 'actual', label: 'Actual', format: 'number' },
                { key: 'target', label: 'Planned', format: 'number' },
                { key: 'status', label: 'Status' },
              ],
              rows: goals.map((g) => ({ goal: goalLabel(g), actual: g.actual, target: g.target, status: GOAL_STATUS[g.status] })),
              emptyText: 'No measurable targets were set.',
            },
            { type: 'text', items: [plan.objective && { heading: 'Weekly objective', body: plan.objective }, plan.behavioural_goals && { heading: 'Behavioural goals', body: plan.behavioural_goals }].filter(Boolean) as { heading: string; body: string }[] },
          ]
        : [{ type: 'text', items: [{ body: 'No weekly plan was saved for this week.' }] }],
    },
    { id: 'days', title: 'Day by day', blocks: [dayChart(d.trades), dayTable(d.trades)] },
    { id: 'trades', title: 'Trades', blocks: [tradesTable(d.trades, d)] },
    {
      id: 'review',
      title: 'Weekly review',
      blocks: [
        {
          type: 'text',
          items: plan
            ? ([
                ['What went well', plan.review_went_well],
                ['What went wrong', plan.review_went_wrong],
                ['Rules followed', plan.review_rules_followed],
                ['Rules broken', plan.review_rules_broken],
                ['Biggest mistake', plan.review_biggest_mistake],
                ['Best trade', tl(best)],
                ['Worst trade', tl(worst)],
                ['Main lesson', plan.review_main_lesson],
                ['Improvements for next week', plan.review_improvements],
              ]
                .filter(([, v]) => v)
                .map(([h, v]) => ({ heading: h as string, body: v as string })) as { heading: string; body: string }[])
            : [{ body: 'No weekly review recorded.' }],
        },
      ],
    },
    { id: 'screenshots', title: 'Screenshots', blocks: o.includeScreenshots ? screenshotsBlock(d.trades, d) : [] },
  ]
}

function periodReport(d: ReportData, o: ReportOptions, byMonth: boolean): Built {
  return [
    { id: 'summary', title: 'Summary', blocks: [summaryBlock(d.trades, d)] },
    { id: 'equity', title: 'Equity curve', blocks: [equityChart(d.trades)] },
    { id: 'periods', title: byMonth ? 'Monthly results' : 'Daily results', blocks: byMonth ? breakdownBlocks(d.trades, d, 'month') : [dayChart(d.trades), dayTable(d.trades)] },
    { id: 'pairs', title: 'By currency pair', blocks: breakdownBlocks(d.trades, d, 'pair') },
    { id: 'sessions', title: 'By session', blocks: breakdownBlocks(d.trades, d, 'session') },
    { id: 'strategies', title: 'By strategy', blocks: breakdownBlocks(d.trades, d, 'strategy') },
    { id: 'trades', title: 'Trades', blocks: [tradesTable(d.trades, d)] },
    { id: 'screenshots', title: 'Screenshots', blocks: o.includeScreenshots ? screenshotsBlock(d.trades, d) : [] },
  ]
}

function analyticsReport(d: ReportData): Built {
  const dist = rDistribution(d.trades)
  return [
    { id: 'summary', title: 'Performance statistics', blocks: [summaryBlock(d.trades, d)] },
    { id: 'equity', title: 'Equity curve', blocks: [equityChart(d.trades)] },
    { id: 'distribution', title: 'Win/loss distribution', blocks: [{ type: 'chart', kind: 'bar', title: 'Closed trades by realised R', unit: 'count', labels: dist.map((b) => b.label), values: dist.map((b) => b.count) }] },
    ...(['pair', 'session', 'strategy', 'month', 'weekday', 'direction', 'adherence'] as Dimension[]).map((dim) => ({ id: `by_${dim}`, title: `By ${DIMENSION_LABELS[dim].toLowerCase()}`, blocks: breakdownBlocks(d.trades, d, dim) })),
  ]
}

function psychologyReport(d: ReportData): Built {
  const avg = emotionAverages(d.psychology)
  const flags = flagCounts(d.psychology)
  const out = emotionOutcomes(d.psychology, d.trades)
  const fo = flagOutcomes(d.psychology, d.trades)
  const disc = disciplineScore(d.psychology)
  const adh = adherenceScore(d.trades.map((t) => t.rule_adherence))
  const cell = (s: { trades: number; winRate: number | null; avgR: number | null }) => (s.trades ? `${s.trades} · ${Math.round((s.winRate ?? 0) * 100)}% · ${s.avgR ?? '—'}R` : '—')
  return [
    {
      id: 'summary',
      title: 'Summary',
      blocks: [
        {
          type: 'kv',
          items: [
            { label: 'Entries', value: d.psychology.length, format: 'number' },
            { label: 'Discipline score', value: disc == null ? null : `${disc}/100` },
            { label: 'Rule adherence (trades)', value: adh == null ? null : adh / 100, format: 'percent' },
            ...BEHAVIOUR_FLAGS.map((f) => ({ label: FLAG_LABELS[f], value: flags[f], format: 'number' as const })),
          ],
        },
      ],
    },
    {
      id: 'averages',
      title: 'Average emotional state',
      blocks: [
        { type: 'chart', kind: 'bar', title: 'Average rating (0–10)', unit: 'count', labels: EMOTIONS.map((e) => EMOTION_LABELS[e]), values: EMOTIONS.map((e) => avg[e].avg ?? 0) },
        {
          type: 'table',
          name: 'Emotions',
          columns: [
            { key: 'emotion', label: 'Emotion' },
            { key: 'avg', label: 'Average (0–10)', format: 'number' },
            { key: 'n', label: 'Entries', format: 'number' },
          ],
          rows: EMOTIONS.map((e) => ({ emotion: EMOTION_LABELS[e], avg: avg[e].avg, n: avg[e].n })),
        },
      ],
    },
    {
      id: 'outcomes',
      title: 'Emotions vs results',
      blocks: [
        {
          type: 'table',
          name: 'Emotions vs results',
          columns: [{ key: 'emotion', label: 'Emotion (trades · win % · avg R)' }, ...LEVELS.map((l) => ({ key: l.id, label: l.label }))],
          rows: EMOTIONS.map((e) => ({ emotion: EMOTION_LABELS[e], low: cell(out[e].low), mid: cell(out[e].mid), high: cell(out[e].high) })),
        },
      ],
    },
    {
      id: 'flags',
      title: 'Behaviour patterns',
      blocks: [
        {
          type: 'table',
          name: 'Behaviour',
          columns: [
            { key: 'flag', label: 'Behaviour' },
            { key: 'count', label: 'Entries', format: 'number' },
            { key: 'flagged', label: 'When recorded' },
            { key: 'clear', label: 'Otherwise' },
          ],
          rows: BEHAVIOUR_FLAGS.map((f) => ({ flag: FLAG_LABELS[f], count: flags[f], flagged: cell(fo[f].flagged), clear: cell(fo[f].clear) })),
        },
      ],
    },
    {
      id: 'entries',
      title: 'Journal entries',
      blocks: [
        {
          type: 'text',
          items: [...d.psychology]
            .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
            .map((e) => ({
              heading: `${fmtDate(e.entry_date)} · ${PHASE_LABELS[e.phase]}`,
              body: [
                EMOTIONS.filter((k) => e[k] != null)
                  .map((k) => `${EMOTION_LABELS[k]} ${e[k]}`)
                  .join(', '),
                BEHAVIOUR_FLAGS.filter((f) => e[f]).map((f) => FLAG_LABELS[f]).join(', '),
                e.observations,
              ]
                .filter(Boolean)
                .join('\n'),
            })),
        },
      ],
    },
  ]
}

function goalsReport(d: ReportData): Built {
  const weeks = d.plans.filter((p) => p.week_start <= d.range.to)
  const weekTrades = (ws: string) => {
    const end = toISODate(addDays(parseISODate(ws), 6))
    return d.trades.filter((t) => t.trade_date >= ws && t.trade_date <= end)
  }
  return [
    {
      id: 'overview',
      title: 'Weeks overview',
      blocks: [
        {
          type: 'table',
          name: 'Weeks',
          emptyText: 'No weekly plans in this period.',
          columns: [
            { key: 'week', label: 'Week of', format: 'date' },
            { key: 'targetR', label: 'Target R', format: 'r' },
            { key: 'actualR', label: 'Actual R', format: 'r', total: true },
            { key: 'targetMoney', label: 'Target', format: 'money' },
            { key: 'actualMoney', label: 'Actual', format: 'money', total: true },
            { key: 'trades', label: 'Trades', format: 'number', total: true },
            { key: 'reviewed', label: 'Reviewed' },
          ],
          rows: weeks.map((p) => {
            const s = summarise(weekTrades(p.week_start))
            return { week: p.week_start, targetR: p.target_r, actualR: s.totalR, targetMoney: p.target_amount, actualMoney: s.netPnl, trades: s.totalTrades, reviewed: p.reviewed_at ? 'Yes' : 'No' }
          }),
        },
      ],
    },
    {
      id: 'progress',
      title: 'Progress against targets',
      blocks: weeks.length
        ? weeks.map(
            (p): Block => ({
              type: 'table',
              name: `Week ${p.week_start}`,
              columns: [
                { key: 'goal', label: `Week of ${fmtDate(p.week_start)}` },
                { key: 'actual', label: 'Actual', format: 'number' },
                { key: 'target', label: 'Planned', format: 'number' },
                { key: 'status', label: 'Status' },
              ],
              rows: weeklyProgress(p, weekTrades(p.week_start)).map((g) => ({ goal: goalLabel(g), actual: g.actual, target: g.target, status: GOAL_STATUS[g.status] })),
              emptyText: 'No measurable targets set.',
            }),
          )
        : [{ type: 'text', items: [{ body: 'No weekly plans in this period.' }] }],
    },
    {
      id: 'reviews',
      title: 'Weekly reviews',
      blocks: [
        {
          type: 'text',
          items: weeks
            .filter((p) => p.reviewed_at || p.objective)
            .map((p) => ({
              heading: `Week of ${fmtDate(p.week_start)}`,
              body: [
                p.objective && `Objective: ${p.objective}`,
                p.behavioural_goals && `Behavioural goals: ${p.behavioural_goals}`,
                p.review_went_well && `Went well: ${p.review_went_well}`,
                p.review_went_wrong && `Went wrong: ${p.review_went_wrong}`,
                p.review_rules_followed && `Rules followed: ${p.review_rules_followed}`,
                p.review_rules_broken && `Rules broken: ${p.review_rules_broken}`,
                p.review_biggest_mistake && `Biggest mistake: ${p.review_biggest_mistake}`,
                p.review_main_lesson && `Main lesson: ${p.review_main_lesson}`,
                p.review_improvements && `Improvements: ${p.review_improvements}`,
              ]
                .filter(Boolean)
                .join('\n'),
            })),
        },
      ],
    },
  ]
}

function strategyReport(d: ReportData, o: ReportOptions): Built {
  const active = d.strategies.filter((s) => !s.is_archived || d.trades.some((t) => t.strategy_id === s.id))
  return [
    { id: 'comparison', title: 'Strategy comparison', blocks: breakdownBlocks(d.trades, d, 'strategy') },
    {
      id: 'details',
      title: 'Strategy details',
      blocks: active.flatMap((s): Block[] => {
        const mine = d.trades.filter((t) => t.strategy_id === s.id)
        const sum = summarise(mine)
        return [
          {
            type: 'text',
            items: [
              {
                heading: `${s.name}${s.is_archived ? ' (archived)' : ''}`,
                body: [
                  s.description,
                  s.sessions.length && `Sessions: ${s.sessions.map((x) => SESSION_LABELS[x]).join(', ')}`,
                  s.pairs.length && `Pairs: ${s.pairs.join(', ')}`,
                  s.entry_conditions && `Entry: ${s.entry_conditions}`,
                  s.exit_conditions && `Exit: ${s.exit_conditions}`,
                  s.risk_rules && `Risk rules: ${s.risk_rules}`,
                  s.checklist.length && `Checklist: ${s.checklist.join('; ')}`,
                  s.notes && `Notes: ${s.notes}`,
                ]
                  .filter(Boolean)
                  .join('\n'),
              },
            ],
          },
          {
            type: 'kv',
            items: [
              { label: 'Trades', value: sum.totalTrades, format: 'number' },
              { label: 'Win rate', value: sum.winRate, format: 'percent' },
              { label: 'Net R', value: sum.totalR, format: 'r' },
              { label: 'Net P/L', value: sum.netPnl, format: 'money' },
              { label: 'Expectancy', value: sum.expectancyR == null ? null : Math.round(sum.expectancyR * 100) / 100, format: 'r' },
            ],
          },
        ]
      }),
    },
    {
      id: 'examples',
      title: 'Example screenshots',
      blocks: o.includeScreenshots
        ? active
            .filter((s) => d.strategyImages[s.id]?.length)
            .map((s): Block => ({ type: 'images', items: d.strategyImages[s.id].map((i) => ({ url: i.url, caption: `${s.name}${i.caption ? ` · ${i.caption}` : ''}` })) }))
        : [],
    },
  ]
}

function mistakeReport(d: ReportData): Built {
  const t = mistakeTotals(d.mistakes)
  const cats = byCategory(d.mistakes)
  const catColumns = [
    { key: 'category', label: 'Category' },
    { key: 'count', label: 'Count', format: 'number' as const, total: true },
    { key: 'money', label: 'Cost', format: 'money' as const, total: true },
    { key: 'r', label: 'Cost (R)', format: 'r' as const, total: true },
    { key: 'repeats', label: 'Marked repeat', format: 'number' as const, total: true },
    { key: 'last', label: 'Last', format: 'date' as const },
  ]
  const catRow = (c: (typeof cats)[number]) => ({ category: c.category, count: c.count, money: c.money, r: c.r, repeats: c.repeats, last: c.lastDate })
  return [
    {
      id: 'summary',
      title: 'Summary',
      blocks: [
        {
          type: 'kv',
          items: [
            { label: 'Mistakes', value: t.count, format: 'number' },
            { label: 'Cost', value: t.money, format: 'money' },
            { label: 'Cost (R)', value: t.r, format: 'r' },
            { label: 'Repeat rate', value: t.repeatRate, format: 'percent' },
          ],
        },
      ],
    },
    { id: 'categories', title: 'By category', blocks: [{ type: 'chart', kind: 'bar', title: 'Mistakes per category', unit: 'count', labels: cats.map((c) => c.category), values: cats.map((c) => c.count) }, { type: 'table', name: 'Categories', columns: catColumns, rows: cats.map(catRow), emptyText: 'No mistakes logged.' }] },
    { id: 'recurring', title: 'Recurring mistakes', blocks: [{ type: 'table', name: 'Recurring', columns: catColumns, rows: recurring(d.mistakes).map(catRow), emptyText: 'No recurring mistakes in this period.' }] },
    {
      id: 'monthly',
      title: 'Per month',
      blocks: [
        {
          type: 'table',
          name: 'Per month',
          columns: [
            { key: 'month', label: 'Month' },
            { key: 'count', label: 'Mistakes', format: 'number', total: true },
            { key: 'r', label: 'Cost (R)', format: 'r', total: true },
          ],
          rows: monthlyCounts(d.mistakes).map((m) => ({ month: m.month, count: m.count, r: m.r })),
        },
      ],
    },
    {
      id: 'log',
      title: 'Mistake log',
      blocks: [
        {
          type: 'table',
          name: 'Mistake log',
          emptyText: 'No mistakes logged.',
          columns: [
            { key: 'date', label: 'Date', format: 'date' },
            { key: 'category', label: 'Category' },
            { key: 'description', label: 'Description' },
            { key: 'cause', label: 'Cause' },
            { key: 'money', label: 'Cost', format: 'money', total: true },
            { key: 'r', label: 'R', format: 'r', total: true },
            { key: 'fix', label: 'Corrective action' },
            { key: 'repeat', label: 'Repeat' },
          ],
          rows: [...d.mistakes]
            .sort((a, b) => a.mistake_date.localeCompare(b.mistake_date))
            .map((m) => ({ date: m.mistake_date, category: m.category, description: m.description, cause: m.cause, money: m.financial_impact, r: m.r_impact, fix: m.corrective_action, repeat: m.is_repeat ? 'Yes' : '' })),
        },
      ],
    },
  ]
}

function screenshotReport(d: ReportData, o: ReportOptions): Built {
  const withImages = d.trades.filter((t) => d.images[t.id]?.length)
  return [
    {
      id: 'index',
      title: 'Index',
      blocks: [
        {
          type: 'table',
          name: 'Screenshot index',
          emptyText: 'No screenshots in this period.',
          columns: [
            { key: 'date', label: 'Date', format: 'date' },
            { key: 'trade', label: 'Trade' },
            { key: 'count', label: 'Screenshots', format: 'number', total: true },
            { key: 'stages', label: 'Stages' },
          ],
          rows: withImages.map((t) => ({ date: t.trade_date, trade: `${t.pair} ${t.direction}`, count: d.images[t.id].length, stages: [...new Set(d.images[t.id].map((i) => STAGE_LABELS[i.stage]))].join(', ') })),
        },
      ],
    },
    { id: 'screenshots', title: 'Screenshots', blocks: o.includeScreenshots ? screenshotsBlock(d.trades, d) : [{ type: 'text', items: [{ body: 'Screenshots are switched off for this report.' }] }] },
  ]
}

function calendarReport(d: ReportData): Built {
  const days = aggregateDays(d.trades)
  const months: string[] = []
  for (let m = d.range.from.slice(0, 7); m <= d.range.to.slice(0, 7); ) {
    months.push(m)
    const dt = parseISODate(`${m}-01`)
    m = toISODate(new Date(dt.getFullYear(), dt.getMonth() + 1, 1)).slice(0, 7)
    if (months.length > 36) break
  }
  const cell = (iso: string, inMonth: boolean) => {
    if (!inMonth) return ''
    const s = days.get(iso)
    const n = Number(iso.slice(8))
    if (!s) return String(n)
    return `${n}\n${s.r > 0 ? '+' : ''}${s.r}R · ${s.trades}t${s.adherence != null ? `\n${s.adherence}% rules` : ''}`
  }
  return [
    {
      id: 'months',
      title: 'Month calendars',
      blocks: months.map((m): Block => {
        const dt = parseISODate(`${m}-01`)
        return {
          type: 'table',
          name: dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
          columns: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w, i) => ({ key: String(i), label: `${w}` })),
          rows: monthGrid(dt.getFullYear(), dt.getMonth()).map((week) => Object.fromEntries(week.map((c, i) => [String(i), cell(c.date, c.inMonth)]))),
        }
      }),
    },
    { id: 'days', title: 'Trading days', blocks: [dayTable(d.trades)] },
    {
      id: 'notes',
      title: 'Day notes',
      blocks: [{ type: 'text', items: d.calendar.filter((c) => c.note || !c.is_trading_day).map((c) => ({ heading: `${fmtDate(c.calendar_date)}${c.is_trading_day ? '' : ' · rest day'}`, body: c.note ?? '' })) }],
    },
  ]
}

/* ---------- Entry point ---------- */

export function buildSections(category: ReportCategory, d: ReportData, o: ReportOptions): Built {
  switch (category) {
    case 'trade':
      return tradeReport(d, o)
    case 'daily':
      return dailyReport(d, o)
    case 'weekly':
      return weeklyReport(d, o)
    case 'monthly':
      return periodReport(d, o, false)
    case 'quarterly':
    case 'yearly':
      return periodReport(d, o, true)
    case 'analytics':
      return analyticsReport(d)
    case 'psychology':
      return psychologyReport(d)
    case 'goals':
      return goalsReport(d)
    case 'strategy':
      return strategyReport(d, o)
    case 'mistake':
      return mistakeReport(d)
    case 'screenshot':
      return screenshotReport(d, o)
    case 'calendar':
      return calendarReport(d)
    case 'complete':
      return o.combine.flatMap((c) =>
        buildSections(c, d, o).map((s) => ({ ...s, id: `${c}:${s.id}`, title: `${CATEGORY_INFO[c].title.replace(/ Reports$/, '')} · ${s.title}` })),
      )
    case 'backup':
      return []
  }
}

export function periodLabel(from: string, to: string): string {
  return from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`
}

export function buildReport(category: ReportCategory, d: ReportData, o: ReportOptions, currency: string): ReportDoc {
  const info = CATEGORY_INFO[category]
  const sections: ReportSection[] = buildSections(category, d, o)
    .filter((s) => !o.exclude.includes(s.id))
    .filter((s) => s.blocks.length > 0)
  return {
    title: info.title.replace(/s$/, ''),
    subtitle: info.description,
    category,
    periodLabel: periodLabel(o.from, o.to),
    generatedAt: new Date().toISOString(),
    currency,
    logoUrl: '/brand/logo-on-white.png',
    sections,
  }
}
