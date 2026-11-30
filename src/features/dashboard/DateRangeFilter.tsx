import { useState } from 'react'
import { cx, Input } from '@/components/ui'
import { isValidRange, rangeForPreset, type DateRange, type RangePreset } from '@/utils/dates'

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
  { id: 'custom', label: 'Custom' },
]

export interface RangeSelection {
  preset: RangePreset
  range: DateRange
}

export function DateRangeFilter({ value, onChange }: { value: RangeSelection; onChange(v: RangeSelection): void }) {
  const [draft, setDraft] = useState<DateRange>(value.range)
  const invalid = value.preset === 'custom' && !isValidRange(draft)

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:items-end">
      <div role="tablist" aria-label="Date range" className="glass flex max-w-full overflow-x-auto rounded-full p-1">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={value.preset === p.id}
            onClick={() => {
              if (p.id === 'custom') onChange({ preset: 'custom', range: value.range })
              else onChange({ preset: p.id, range: rangeForPreset(p.id) })
              if (p.id === 'custom') setDraft(value.range)
            }}
            className={cx(
              'h-8 shrink-0 rounded-full px-3.5 text-xs font-medium transition-colors',
              value.preset === p.id ? 'bg-accent/16 text-accent' : 'text-muted hover:text-fg',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="From"
            className="h-9 w-40"
            value={draft.from}
            onChange={(e) => {
              const next = { ...draft, from: e.target.value }
              setDraft(next)
              if (isValidRange(next)) onChange({ preset: 'custom', range: next })
            }}
          />
          <span className="text-xs text-muted">to</span>
          <Input
            type="date"
            aria-label="To"
            className="h-9 w-40"
            value={draft.to}
            onChange={(e) => {
              const next = { ...draft, to: e.target.value }
              setDraft(next)
              if (isValidRange(next)) onChange({ preset: 'custom', range: next })
            }}
          />
          {invalid && <span className="text-xs text-negative">Start must be before end</span>}
        </div>
      )}
    </div>
  )
}
