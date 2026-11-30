import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Archive, BookOpen, Brain, CalendarDays, CalendarRange, FileText, Flag, Image as ImageIcon, LineChart, Save, ShieldAlert, Library, Layers, CalendarClock, Sun } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Button, CardHeader, EmptyState, ErrorNotice, friendlyError, GlassCard, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { DateRangeFilter, type RangeSelection } from '@/features/dashboard/DateRangeFilter'
import { getReportPreferences, saveReportPreferences, type SavedReportOptions } from '@/services/reportPreferences'
import { rangeForPreset } from '@/utils/dates'
import { BackupPanel } from './BackupPanel'
import { ExportCard } from './ExportCard'
import { buildReport, CATEGORY_INFO, COMBINABLE } from './builders'
import { loadReportData } from './reportData'
import { ReportPreview } from './ReportPreview'
import { REPORT_CATEGORIES, type ReportCategory } from './reportTypes'

const ICONS: Record<ReportCategory, typeof FileText> = {
  trade: BookOpen,
  daily: Sun,
  weekly: CalendarRange,
  monthly: CalendarDays,
  quarterly: CalendarClock,
  yearly: CalendarClock,
  analytics: LineChart,
  psychology: Brain,
  goals: Flag,
  strategy: Library,
  mistake: ShieldAlert,
  screenshot: ImageIcon,
  calendar: CalendarDays,
  complete: Layers,
  backup: Archive,
}

export function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Each category has its own report. Preview it, then print or download it as PDF, PowerPoint or Excel." />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORT_CATEGORIES.map((c, i) => {
          const Icon = ICONS[c]
          const info = CATEGORY_INFO[c]
          return (
            <Link key={c} to={`/reports/${c}`} className="group">
              <GlassCard className="flex h-full gap-3 p-4 transition-colors group-hover:border-accent/40">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-fg">
                    <span className="text-subtle">{i + 1}.</span> {info.title}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{info.description}</p>
                </div>
              </GlassCard>
            </Link>
          )
        })}
      </div>
    </>
  )
}

export function ReportBuilderPage() {
  const { category: raw = '' } = useParams()
  const category = (REPORT_CATEGORIES as readonly string[]).includes(raw) ? (raw as ReportCategory) : null
  if (!category)
    return (
      <GlassCard>
        <EmptyState icon={FileText} title="Unknown report" action={<Link to="/reports" className="text-sm text-accent hover:underline">All reports</Link>} />
      </GlassCard>
    )
  if (category === 'backup') return <BackupPanel />
  return <BuilderWithPrefs key={category} category={category} />
}

/** Loads the saved defaults for the category first, so the builder starts from them. */
function BuilderWithPrefs({ category }: { category: ReportCategory }) {
  const prefs = useAsync(() => getReportPreferences(category).catch(() => null), [category])
  if (prefs.loading) return <Skeleton className="h-[70vh] rounded-3xl" />
  return <Builder category={category} saved={prefs.data ?? null} />
}

function Builder({ category, saved }: { category: ReportCategory; saved: SavedReportOptions | null }) {
  const info = CATEGORY_INFO[category]
  const { profile } = useAuth()
  const toast = useToast()
  const currency = profile?.base_currency ?? 'USD'
  const [selection, setSelection] = useState<RangeSelection>(() => ({ preset: info.period ?? 'month', range: rangeForPreset(info.period ?? 'month') }))
  const [exclude, setExclude] = useState<string[]>(saved?.exclude ?? [])
  const [includeScreenshots, setIncludeScreenshots] = useState(saved?.includeScreenshots ?? category === 'screenshot')
  const [includeNotes, setIncludeNotes] = useState(saved?.includeNotes ?? true)
  const [combine, setCombine] = useState<ReportCategory[]>(saved?.combine?.length ? saved.combine : ['monthly', 'analytics', 'psychology', 'goals', 'mistake'])

  const range = selection.range
  const wantsScreens = includeScreenshots && (category !== 'complete' || combine.some((c) => CATEGORY_INFO[c].screenshots))
  const data = useAsync(
    () => (loadReportData(range, { screenshots: wantsScreens, strategyImages: wantsScreens && (category === 'strategy' || combine.includes('strategy')), startingBalance: profile?.starting_balance })),
    [range.from, range.to, wantsScreens, category],
  )
  const doc = useMemo(
    () => (data.data ? buildReport(category, data.data, { from: range.from, to: range.to, exclude, includeScreenshots, includeNotes, combine }, currency) : null),
    [data.data, category, currency, range.from, range.to, exclude, includeScreenshots, includeNotes, combine],
  )

  async function savePrefs() {
    try {
      await saveReportPreferences(category, { exclude, includeScreenshots, includeNotes, combine })
      toast.success('Saved as the default for this report.')
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  return (
    <>
      <Link to="/reports" className="no-print mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> All reports
      </Link>
      <div className="no-print">
        <PageHeader title={info.title} description={info.description} actions={info.period ? <DateRangeFilter value={selection} onChange={setSelection} /> : undefined} />
      </div>

      <div className="report-grid grid grid-cols-1 gap-4 xl:grid-cols-[18rem_1fr]">
        <div className="no-print space-y-4">
          <GlassCard>
            <CardHeader icon={Layers} title="Contents" subtitle="Choose what the report includes" />
            <div className="space-y-2 px-5 pb-5">
              {category === 'complete' ? (
                <>
                  <p className="text-xs text-muted">Categories to combine</p>
                  {COMBINABLE.map((c) => (
                    <Check key={c} label={CATEGORY_INFO[c].title.replace(/ Reports$/, '')} checked={combine.includes(c)} onChange={(on) => setCombine((x) => (on ? [...x, c].sort((a, b) => COMBINABLE.indexOf(a) - COMBINABLE.indexOf(b)) : x.filter((y) => y !== c)))} />
                  ))}
                </>
              ) : (
                info.sections.filter((s) => s.id !== 'screenshots').map((s) => <Check key={s.id} label={s.title} checked={!exclude.includes(s.id)} onChange={(on) => setExclude((x) => (on ? x.filter((y) => y !== s.id) : [...x, s.id]))} />)
              )}
              <div className="my-2 border-t border-line" />
              {(info.screenshots || category === 'strategy' || category === 'complete') && <Check label="Include screenshots" checked={includeScreenshots} onChange={setIncludeScreenshots} />}
              {(category === 'trade' || category === 'complete') && <Check label="Include trade notes" checked={includeNotes} onChange={setIncludeNotes} />}
              <Button size="sm" variant="ghost" icon={Save} onClick={savePrefs} className="mt-1">
                Save as default
              </Button>
            </div>
          </GlassCard>
          <ExportCard doc={doc} />
        </div>

        <div className="report-print-root min-w-0">
          {data.error && <ErrorNotice error={data.error} onRetry={data.reload} />}
          {data.loading || !doc ? (
            <Skeleton className="no-print mx-auto h-[70vh] max-w-[210mm] rounded-2xl" />
          ) : (
            <div className="rounded-3xl bg-[#d9dee1]/10 p-2 md:p-4 print:bg-transparent print:p-0">
              <ReportPreview doc={doc} />
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-fg">
      <input type="checkbox" className="size-4 accent-[var(--tj-accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

