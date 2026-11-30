import type { TradeFormValues } from '@/features/journal/tradeForm'

/**
 * Best-effort extraction of trade details from slide text. Results only pre-fill the
 * editable draft and are always shown to the user as "detected" for confirmation.
 */
export interface Detected {
  values: Partial<TradeFormValues>
  /** Human-readable list of what was detected, e.g. ["pair EURUSD", "direction sell"]. */
  found: string[]
}

const CCY = 'EUR|GBP|USD|JPY|CHF|AUD|CAD|NZD|XAU|XAG|SGD|HKD|ZAR|NOK|SEK|MXN|TRY|PLN|CNH'
const PAIR_RE = new RegExp(`\\b(${CCY})\\s*[/\\-_ ]?\\s*(${CCY})\\b`, 'i')
const INDEX_RE = /\b(US30|NAS100|SPX500|US500|GER40|GER30|DAX40|UK100|JP225|BTCUSD|ETHUSD|USOIL|UKOIL)\b/i
/** Common nicknames → instrument symbol. */
const ALIASES: [RegExp, string][] = [
  [/\b(nas|nasdaq|nq|ustec)\b/i, 'NAS100'],
  [/\b(spooz|spoos|spx|s&p ?500)(?![\w])/i, 'SPX500'],
  [/\b(dow|dji)\b/i, 'US30'],
  [/\bgold\b/i, 'XAUUSD'],
  [/\bsilver\b/i, 'XAGUSD'],
  [/\bdax\b/i, 'GER40'],
  [/\b(bitcoin|btc)\b/i, 'BTCUSD'],
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/**
 * @param fallbackYear used when the text has a day and month but no year
 *   (e.g. "Wednesday 27th September"); journal decks are chronological, so the caller
 *   passes the year of the most recent dated slide.
 */
export function detectDate(text: string, fallbackYear?: number): string | null {
  let m = text.match(/\b(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b/)
  if (m) return validDate(+m[1], +m[2], +m[3])
  // Day-first numeric dates (dd/mm/yyyy, dd.mm.yy) — the common format outside the US.
  m = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/)
  if (m) {
    const dayFirst = validDate(+m[3], +m[2], +m[1])
    if (dayFirst) return dayFirst
    return validDate(+m[3], +m[1], +m[2])
  }
  // Exact month names or abbreviations only, so "Market 15" is never read as March 15.
  const mon = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?'
  const month = (name: string) => MONTHS.indexOf(name.toLowerCase().slice(0, 3)) + 1
  const year = (y: string | undefined) => (y ? +y : fallbackYear)
  // "14 March 2025", "14th March, 2025", "27th September" (no year)
  m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${mon}(?:\\s*,?\\s*(\\d{4}))?`, 'i'))
  if (m && year(m[3])) return validDate(year(m[3])!, month(m[2]), +m[1])
  // "March 14, 2025", "June 01,2023", "July 14TH ,2023", "September 12th" (no year)
  m = text.match(new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:\\s*,?\\s*(\\d{4}))?`, 'i'))
  if (m && year(m[3])) return validDate(year(m[3])!, month(m[1]), +m[2])
  return null
}

export function detectTrade(text: string, opts: { fallbackYear?: number } = {}): Detected {
  const values: Partial<TradeFormValues> = {}
  const found: string[] = []
  const t = text.replace(/−/g, '-')

  const pair = t.match(PAIR_RE)
  if (pair && pair[1].toUpperCase() !== pair[2].toUpperCase()) {
    values.pair = (pair[1] + pair[2]).toUpperCase()
    found.push(`pair ${values.pair}`)
  } else {
    const idx = t.match(INDEX_RE)
    const alias = idx ? null : ALIASES.find(([re]) => re.test(t))
    if (idx || alias) {
      values.pair = idx ? idx[1].toUpperCase() : alias![1]
      found.push(`instrument ${values.pair}`)
    }
  }

  const buy = /\b(buy|long|bought)\b/i.test(t)
  const sell = /\b(sell|short|sold)\b/i.test(t)
  if (buy !== sell) {
    values.direction = buy ? 'buy' : 'sell'
    found.push(`direction ${values.direction}`)
  }

  const date = detectDate(t, opts.fallbackYear)
  if (date) {
    values.trade_date = date
    found.push(`date ${date}`)
  }

  const time = t.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)\b/)
  if (time) {
    values.entry_time = `${pad(+time[1])}:${time[2]}`
    found.push(`time ${values.entry_time}`)
  }

  const r = t.match(/(^|[\s(:=])([+-]?\d{1,3}(?:\.\d{1,2})?)\s?R\b/)
  if (r) {
    values.result_r = String(Number(r[2]))
    found.push(`result ${values.result_r}R`)
  }

  const rr = t.match(/\b(?:RR|R:R|R\/R|risk[\s-]?reward)\s*[:=]?\s*(?:1\s*[:/]\s*)?(\d{1,2}(?:\.\d{1,2})?)\b/i)
  if (rr) {
    values.planned_rr = rr[1]
    found.push(`planned R:R 1:${rr[1]}`)
  }

  if (/\b(break\s?even|BE)\b/.test(t)) values.outcome = 'breakeven'
  else if (/\b(win|won|winner|tp hit|target hit|take profit hit)\b/i.test(t)) values.outcome = 'win'
  else if (/\b(loss|lost|loser|sl hit|stopped out|stop hit)\b/i.test(t)) values.outcome = 'loss'
  else if (values.result_r != null) {
    const n = Number(values.result_r)
    values.outcome = n > 0 ? 'win' : n < 0 ? 'loss' : 'breakeven'
  }
  if (values.outcome) found.push(`outcome ${values.outcome}`)

  const session = /\b(london|ny|new york|asia|asian|tokyo|sydney)\b/i.exec(t)?.[1].toLowerCase()
  if (session) {
    values.session = session === 'london' ? 'london' : session === 'ny' || session === 'new york' ? 'new_york' : session === 'sydney' ? 'sydney' : 'asian'
    found.push(`session ${session}`)
  }

  return { values, found }
}
