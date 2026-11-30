import { getSupabase } from '@/lib/supabase/client'
import type { ReportCategory } from '@/features/reports/reportTypes'

/** Saved report options (sections, screenshots, combined categories) per category. */
export interface SavedReportOptions {
  exclude?: string[]
  includeScreenshots?: boolean
  includeNotes?: boolean
  combine?: ReportCategory[]
}

export async function getReportPreferences(category: ReportCategory): Promise<SavedReportOptions | null> {
  const { data, error } = await getSupabase().from('report_preferences').select('options').eq('category', category).maybeSingle()
  if (error) throw error
  return (data?.options as SavedReportOptions | undefined) ?? null
}

export async function saveReportPreferences(category: ReportCategory, options: SavedReportOptions): Promise<void> {
  const { error } = await getSupabase().from('report_preferences').upsert({ category, options }, { onConflict: 'user_id,category' })
  if (error) throw error
}
