import { Link } from 'react-router-dom'
import { Construction } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { EmptyState, GlassCard } from '@/components/ui'
import type { NavItem } from '@/components/navigation/navItems'

const SCOPE: Record<string, string> = {
  '/journal': 'Trade entry and editing, screenshot uploads and gallery, filtering, and PowerPoint (.pptx) import into editable journal entries.',
  '/calendar': 'Monthly, weekly and daily calendar views built from your trade dates, with per-day P/L and rule adherence.',
  '/goals': 'Weekly targets, daily objectives and checklists, and weekly reviews.',
  '/analytics': 'Full performance breakdowns by pair, session, strategy, weekday and direction, with charts.',
  '/mindset': 'Emotional state tracking, daily emotional journal and discipline scoring.',
  '/reports': 'Category reports with preview, print, PDF, Excel and PowerPoint export, plus full backup and restore.',
  '/strategies': 'Strategy documentation with checklists, example screenshots and per-strategy performance.',
  '/mistakes': 'Mistake logging with financial and R impact, and recurring-mistake analytics.',
}

/**
 * Honest page for modules scheduled in later phases. The database tables for
 * them already exist (Phase 1 migrations); only the screens are pending.
 */
export function ModulePending({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader title={item.label} />
      <GlassCard>
        <EmptyState icon={Construction} title={`${item.label} is scheduled for Phase ${item.phase}`}>
          <p>{SCOPE[item.to]}</p>
          <p className="mt-2">
            Your data model for this module is already in place. Until then, head back to the{' '}
            <Link to="/" className="text-accent hover:underline">
              Overview
            </Link>
            .
          </p>
        </EmptyState>
      </GlassCard>
    </>
  )
}
