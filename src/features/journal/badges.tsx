import { Badge } from '@/components/ui'
import { OUTCOME_LABELS, type TradeDirection, type TradeOutcome } from '@/types/domain'

export function OutcomeBadge({ outcome }: { outcome: TradeOutcome }) {
  const tone = outcome === 'win' ? 'positive' : outcome === 'loss' ? 'negative' : outcome === 'open' ? 'accent' : 'neutral'
  return <Badge tone={tone}>{OUTCOME_LABELS[outcome]}</Badge>
}

export function DirectionBadge({ direction }: { direction: TradeDirection }) {
  return <Badge tone={direction === 'buy' ? 'positive' : 'negative'}>{direction === 'buy' ? 'Buy' : 'Sell'}</Badge>
}
