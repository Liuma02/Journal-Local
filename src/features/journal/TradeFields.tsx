import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button, cx, Field, friendlyError, Input, Modal, Select, Textarea } from '@/components/ui'
import { createStrategy } from '@/services/trades'
import {
  ADHERENCE_LABELS,
  OUTCOME_LABELS,
  RULE_ADHERENCE,
  SESSION_LABELS,
  TRADE_OUTCOMES,
  TRADING_SESSIONS,
  type StrategyOption,
} from '@/types/domain'
import { COMMON_PAIRS, durationMinutes, formatDuration, parseDecimal, plannedRiskReward, resultInR, type FormErrors, type TradeFormValues } from './tradeForm'

interface Props {
  values: TradeFormValues
  errors: FormErrors
  onChange(patch: Partial<TradeFormValues>): void
  strategies: StrategyOption[]
  onStrategyCreated(s: StrategyOption): void
  currency: string
  /** Prefix for element ids, so two forms can share a page. */
  idPrefix?: string
}

export function TradeFields({ values: v, errors, onChange, strategies, onStrategyCreated, currency, idPrefix = 't' }: Props) {
  const id = (k: string) => `${idPrefix}-${k}`
  const text = (k: keyof TradeFormValues) => ({
    id: id(k),
    value: v[k] as string,
    onChange: (e: { target: { value: string } }) => onChange({ [k]: e.target.value }),
    'aria-invalid': errors[k] ? true : undefined,
  })
  const decimal = (k: keyof TradeFormValues) => ({ ...text(k), inputMode: 'decimal' as const, autoComplete: 'off' })

  const rr = plannedRiskReward(v.direction, parseDecimal(v.entry_price), parseDecimal(v.stop_loss), parseDecimal(v.take_profit))
  const rFromPnl = resultInR(parseDecimal(v.pnl), parseDecimal(v.risk_amount))
  const dur = durationMinutes(v.trade_date, v.entry_time, v.exit_date, v.exit_time)

  return (
    <div className="space-y-6">
      <Section title="Trade" subtitle="When it happened and what you traded">
        <Grid>
          <Field label="Trade date *" htmlFor={id('trade_date')} error={errors.trade_date}>
            <Input type="date" required {...text('trade_date')} />
          </Field>
          <Field label="Entry time" htmlFor={id('entry_time')} error={errors.entry_time}>
            <Input type="time" {...text('entry_time')} />
          </Field>
          <Field label="Currency pair *" htmlFor={id('pair')} error={errors.pair} hint="e.g. EURUSD or EUR/USD">
            <Input list={id('pairs')} autoCapitalize="characters" placeholder="EURUSD" {...text('pair')} />
            <datalist id={id('pairs')}>
              {COMMON_PAIRS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>
          <Field label="Direction *" htmlFor={id('direction')}>
            <div id={id('direction')} role="radiogroup" aria-label="Direction" className="grid h-11 grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1">
              {(['buy', 'sell'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={v.direction === d}
                  onClick={() => onChange({ direction: d })}
                  className={cx(
                    'rounded-xl text-sm font-medium capitalize transition-colors',
                    v.direction === d ? (d === 'buy' ? 'bg-positive/18 text-positive' : 'bg-negative/18 text-negative') : 'text-muted hover:text-fg',
                  )}
                >
                  {d}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Session" htmlFor={id('session')} error={errors.session}>
            <Select {...text('session')}>
              <option value="">Not set</option>
              {TRADING_SESSIONS.map((s) => (
                <option key={s} value={s}>
                  {SESSION_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <StrategyField id={id('strategy')} value={v.strategy_id} strategies={strategies} onChange={(strategy_id) => onChange({ strategy_id })} onCreated={onStrategyCreated} />
        </Grid>
      </Section>

      <Section title="Plan" subtitle="Planned values, set before entry">
        <Grid>
          <Field label="Entry price" htmlFor={id('entry_price')} error={errors.entry_price}>
            <Input placeholder="1.08450" {...decimal('entry_price')} />
          </Field>
          <Field label="Stop-loss" htmlFor={id('stop_loss')} error={errors.stop_loss}>
            <Input placeholder="1.08200" {...decimal('stop_loss')} />
          </Field>
          <Field label="Take-profit" htmlFor={id('take_profit')} error={errors.take_profit}>
            <Input placeholder="1.08950" {...decimal('take_profit')} />
          </Field>
          <Field label="Position size (lots)" htmlFor={id('position_size')} error={errors.position_size}>
            <Input placeholder="0.50" {...decimal('position_size')} />
          </Field>
          <Field label="Risk %" htmlFor={id('risk_percent')} error={errors.risk_percent}>
            <Input placeholder="1" {...decimal('risk_percent')} />
          </Field>
          <Field label={`Risk amount (${currency})`} htmlFor={id('risk_amount')} error={errors.risk_amount}>
            <Input placeholder="100" {...decimal('risk_amount')} />
          </Field>
          <Field
            label="Planned risk:reward"
            htmlFor={id('planned_rr')}
            error={errors.planned_rr}
            hint={rr != null ? (v.planned_rr.trim() ? `From your levels: 1:${rr}` : `Will be saved as 1:${rr} (from your levels)`) : 'Enter the reward multiple, e.g. 2 for 1:2'}
          >
            <Input placeholder={rr != null ? String(rr) : '2'} {...decimal('planned_rr')} />
          </Field>
        </Grid>
      </Section>

      <Section title="Result" subtitle="What actually happened">
        <Grid>
          <Field label="Outcome" htmlFor={id('outcome')}>
            <Select {...text('outcome')}>
              {TRADE_OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {OUTCOME_LABELS[o]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Exit price" htmlFor={id('exit_price')} error={errors.exit_price}>
            <Input placeholder="1.08950" {...decimal('exit_price')} />
          </Field>
          <Field label={`Profit / loss (${currency})`} htmlFor={id('pnl')} error={errors.pnl} hint="Net of fees; negative for a loss">
            <Input placeholder="-100 or 250" {...decimal('pnl')} />
          </Field>
          <Field label={`Fees (${currency})`} htmlFor={id('fees')} error={errors.fees}>
            <Input placeholder="0" {...decimal('fees')} />
          </Field>
          <Field
            label="Result in R"
            htmlFor={id('result_r')}
            error={errors.result_r}
            hint={rFromPnl != null && !v.result_r.trim() ? undefined : 'P/L divided by the amount risked'}
          >
            <div className="flex gap-2">
              <Input placeholder="2.0" {...decimal('result_r')} />
              {rFromPnl != null && String(rFromPnl) !== v.result_r.trim() && (
                <Button type="button" variant="secondary" className="shrink-0" onClick={() => onChange({ result_r: String(rFromPnl) })}>
                  Use {rFromPnl}R
                </Button>
              )}
            </div>
          </Field>
          <Field label="Exit date" htmlFor={id('exit_date')} error={errors.exit_date} hint="Leave blank if same day">
            <Input type="date" {...text('exit_date')} />
          </Field>
          <Field label="Exit time" htmlFor={id('exit_time')} error={errors.exit_time}>
            <Input type="time" {...text('exit_time')} />
          </Field>
          <Field
            label="Duration (minutes)"
            htmlFor={id('duration_minutes')}
            error={errors.duration_minutes}
            hint={dur != null ? (v.duration_minutes.trim() ? `From times: ${formatDuration(dur)}` : `Will be saved as ${formatDuration(dur)}`) : undefined}
          >
            <Input inputMode="numeric" placeholder={dur != null ? String(dur) : '45'} {...text('duration_minutes')} />
          </Field>
        </Grid>
      </Section>

      <Section title="Review" subtitle="Your reflection on the trade">
        <Grid>
          <Field label="Emotional state" htmlFor={id('emotional_state')} error={errors.emotional_state}>
            <Input placeholder="Calm, patient" maxLength={120} {...text('emotional_state')} />
          </Field>
          <Field label="Rule adherence" htmlFor={id('rule_adherence')}>
            <Select {...text('rule_adherence')}>
              <option value="">Not set</option>
              {RULE_ADHERENCE.map((r) => (
                <option key={r} value={r}>
                  {ADHERENCE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tags" htmlFor={id('tags')} hint="Comma-separated">
            <Input placeholder="A+ setup, news" {...text('tags')} />
          </Field>
        </Grid>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Trade analysis" htmlFor={id('analysis')}>
            <Textarea rows={5} placeholder="Why you took it, what you saw, how it played out" {...text('analysis')} />
          </Field>
          <Field label="Lessons learned" htmlFor={id('lessons')}>
            <Textarea rows={5} placeholder="What you'd repeat or change" {...text('lessons')} />
          </Field>
        </div>
      </Section>
    </div>
  )
}

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3">
        <span className="text-sm font-semibold text-fg">{title}</span>
        <span className="ml-2 text-xs text-muted">{subtitle}</span>
      </legend>
      {children}
    </fieldset>
  )
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
}

function StrategyField({
  id,
  value,
  strategies,
  onChange,
  onCreated,
}: {
  id: string
  value: string
  strategies: StrategyOption[]
  onChange(id: string): void
  onCreated(s: StrategyOption): void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const visible = strategies.filter((s) => !s.is_archived || s.id === value)

  async function create() {
    if (!name.trim()) return setError('Enter a name.')
    if (name.trim().length > 120) return setError('Keep the name under 120 characters.')
    setBusy(true)
    setError(null)
    try {
      const s = await createStrategy(name)
      onCreated(s)
      onChange(s.id)
      setOpen(false)
      setName('')
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Field label="Strategy / setup" htmlFor={id}>
      <div className="flex gap-2">
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">None</option>
          {visible.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.is_archived ? ' (archived)' : ''}
            </option>
          ))}
        </Select>
        <Button type="button" variant="secondary" icon={Plus} aria-label="New strategy" className="w-11 shrink-0 px-0" onClick={() => setOpen(true)} />
      </div>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="New strategy">
        <h2 className="text-base font-semibold">New strategy</h2>
        <p className="mt-1 text-xs text-muted">Add the details later in the Strategy Library.</p>
        <div className="mt-4">
          <Field label="Name" htmlFor={`${id}-new`} error={error}>
            <Input
              id={`${id}-new`}
              value={name}
              maxLength={120}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  create()
                }
              }}
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={create} loading={busy}>
            Add strategy
          </Button>
        </div>
      </Modal>
    </Field>
  )
}
