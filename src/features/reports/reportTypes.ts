/**
 * A report is built once as this format-neutral document, then rendered to the
 * on-screen preview / print layout, PDF, PowerPoint and Excel. Values stay raw
 * (numbers, ISO dates) so each renderer formats them its own way; Excel keeps real
 * numbers and formulas.
 */

export const REPORT_CATEGORIES = [
  'trade',
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'analytics',
  'psychology',
  'goals',
  'strategy',
  'mistake',
  'screenshot',
  'calendar',
  'complete',
  'backup',
] as const
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]

export type CellFormat = 'text' | 'number' | 'money' | 'r' | 'percent' | 'date' | 'price'
export type CellValue = string | number | null

export interface TableColumn {
  key: string
  label: string
  format?: CellFormat
  /** Adds a SUM total for this column (Excel formula; computed for the other formats). */
  total?: boolean
  /** For prices: the column holding the instrument, so the right number of decimals is shown. */
  pairKey?: string
}

export type Block =
  | { type: 'kv'; items: { label: string; value: CellValue; format?: CellFormat; tone?: 'positive' | 'negative' }[] }
  | { type: 'table'; name: string; columns: TableColumn[]; rows: Record<string, CellValue>[]; emptyText?: string }
  | { type: 'chart'; kind: 'bar' | 'line'; title: string; unit: 'money' | 'r' | 'count'; labels: string[]; values: number[] }
  | { type: 'text'; items: { heading?: string; body: string }[] }
  | { type: 'images'; items: { url?: string; dataUrl?: string; width?: number; height?: number; caption: string }[] }

export interface ReportSection {
  id: string
  title: string
  blocks: Block[]
}

export interface ReportDoc {
  title: string
  subtitle: string
  category: ReportCategory
  periodLabel: string
  generatedAt: string
  currency: string
  /** Company logo shown on the cover (PNG/JPEG URL). */
  logoUrl?: string
  sections: ReportSection[]
}

export interface ReportOptions {
  from: string
  to: string
  /** Section ids the user switched off. */
  exclude: string[]
  includeScreenshots: boolean
  includeNotes: boolean
  /** Complete Journal: which categories to combine. */
  combine: ReportCategory[]
}
