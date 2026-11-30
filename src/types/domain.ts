/**
 * Domain types mirroring supabase/migrations. They can be cross-checked with
 * `npx supabase gen types typescript`.
 */

export const TRADING_SESSIONS = ['sydney', 'asian', 'london', 'new_york', 'london_ny_overlap', 'other'] as const
export type TradingSession = (typeof TRADING_SESSIONS)[number]

export const SESSION_LABELS: Record<TradingSession, string> = {
  sydney: 'Sydney',
  asian: 'Asian',
  london: 'London',
  new_york: 'New York',
  london_ny_overlap: 'London/NY overlap',
  other: 'Other',
}

export type TradeDirection = 'buy' | 'sell'
export type TradeOutcome = 'win' | 'loss' | 'breakeven' | 'open' | 'cancelled'
export type RuleAdherence = 'followed' | 'partial' | 'broken'
export type ThemeMode = 'dark' | 'light' | 'system'

export interface Profile {
  id: string
  display_name: string | null
  base_currency: string
  timezone: string
  starting_balance: number | null
  theme: ThemeMode
  accent_color: string
  created_at: string
  updated_at: string
}

/** The subset of trade columns needed for dashboard statistics. */
export interface TradeSummaryRow {
  id: string
  trade_date: string
  entry_time: string | null
  pair: string
  session: TradingSession | null
  direction: TradeDirection
  outcome: TradeOutcome
  pnl: number | null
  result_r: number | null
  planned_rr: number | null
  rule_adherence: RuleAdherence | null
  strategy_id: string | null
}

export interface WeeklyPlan {
  id: string
  week_start: string
  target_r: number | null
  target_amount: number | null
  max_weekly_loss: number | null
  max_daily_loss: number | null
  max_trades_per_day: number | null
  risk_per_trade: number | null
  target_win_rate: number | null
  objective: string | null
}

export interface DailyReview {
  id: string
  review_date: string
  reflection: string | null
  objectives: string | null
  updated_at: string
}

/* ---------- Phase 2: journal ---------- */

export const TRADE_OUTCOMES: TradeOutcome[] = ['win', 'loss', 'breakeven', 'open', 'cancelled']
export const OUTCOME_LABELS: Record<TradeOutcome, string> = {
  win: 'Win',
  loss: 'Loss',
  breakeven: 'Breakeven',
  open: 'Open',
  cancelled: 'Cancelled',
}
export const RULE_ADHERENCE: RuleAdherence[] = ['followed', 'partial', 'broken']
export const ADHERENCE_LABELS: Record<RuleAdherence, string> = {
  followed: 'Rules followed',
  partial: 'Partly followed',
  broken: 'Rules broken',
}

export const SCREENSHOT_STAGES = ['pre_trade', 'entry', 'management', 'exit', 'post_trade'] as const
export type ScreenshotStage = (typeof SCREENSHOT_STAGES)[number]
export const STAGE_LABELS: Record<ScreenshotStage, string> = {
  pre_trade: 'Pre-trade analysis',
  entry: 'Entry',
  management: 'Trade management',
  exit: 'Exit',
  post_trade: 'Post-trade analysis',
}

export interface Trade {
  id: string
  user_id: string
  client_ref: string | null
  strategy_id: string | null
  trade_date: string
  entry_time: string | null
  exit_date: string | null
  exit_time: string | null
  duration_minutes: number | null
  pair: string
  session: TradingSession | null
  direction: TradeDirection
  entry_price: number | null
  stop_loss: number | null
  take_profit: number | null
  position_size: number | null
  risk_percent: number | null
  risk_amount: number | null
  planned_rr: number | null
  outcome: TradeOutcome
  exit_price: number | null
  pnl: number | null
  fees: number | null
  result_r: number | null
  emotional_state: string | null
  rule_adherence: RuleAdherence | null
  analysis: string | null
  lessons: string | null
  tags: string[]
  source_import_id: string | null
  /** Set for trades from MetaTrader 5 (report import or live EA): 'mt5', login, position id. */
  external_source: 'mt5' | null
  external_account: string | null
  external_id: string | null
  created_at: string
  updated_at: string
}

/** Columns the user edits; everything else is set by the database or by the MT5 import. */
export type TradeInput = Omit<Trade, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'external_source' | 'external_account' | 'external_id'>

export interface Mt5Connection {
  id: string
  label: string
  key_hint: string
  account_login: string | null
  account_server: string | null
  account_company: string | null
  account_currency: string | null
  last_seen_at: string | null
  last_sync_at: string | null
  last_sync_count: number
  total_synced: number
  last_error: string | null
  revoked_at: string | null
  created_at: string
}

export interface StrategyOption {
  id: string
  name: string
  is_archived: boolean
}

export interface TradeImage {
  id: string
  trade_id: string
  storage_path: string
  stage: ScreenshotStage
  caption: string | null
  position: number
  mime_type: string
  size_bytes: number
  width: number | null
  height: number | null
  source_slide_id: string | null
  created_at: string
  /** Short-lived signed URL, added client-side. */
  url?: string
}

export interface TradeNote {
  id: string
  trade_id: string
  body: string
  created_at: string
  updated_at: string
}

export type ImportStatus = 'uploaded' | 'processing' | 'ready' | 'imported' | 'failed'

export interface ImportedFile {
  id: string
  original_name: string
  storage_path: string
  size_bytes: number
  sha256: string | null
  slide_count: number | null
  slide_aspect: number | null
  status: ImportStatus
  error_message: string | null
  created_at: string
}

export interface SlideImageRef {
  storage_path: string
  mime_type: string
  width: number | null
  height: number | null
  /** Position on the slide as fractions of the slide size (0–1), when known. */
  box: { x: number; y: number; w: number; h: number } | null
  /** Original file name inside the .pptx (e.g. image3.png). */
  name: string
}

export interface ImportedSlide {
  id: string
  import_id: string
  slide_number: number
  title: string | null
  body_text: string | null
  notes_text: string | null
  images: SlideImageRef[]
  trade_id: string | null
  status: 'pending' | 'linked' | 'skipped'
}

/* ---------- Phase 3: calendar and planning ---------- */

/** A full weekly_plans row: targets set before the week, and the review written after it. */
export interface WeeklyPlanRecord extends WeeklyPlan {
  sessions: TradingSession[]
  focus_pairs: string[]
  behavioural_goals: string | null
  review_went_well: string | null
  review_went_wrong: string | null
  review_rules_followed: string | null
  review_rules_broken: string | null
  review_biggest_mistake: string | null
  review_best_trade_id: string | null
  review_worst_trade_id: string | null
  review_main_lesson: string | null
  review_improvements: string | null
  reviewed_at: string | null
  updated_at: string
}

export type WeeklyPlanInput = Omit<WeeklyPlanRecord, 'id' | 'updated_at'>

export interface ChecklistItem {
  text: string
  done: boolean
}

/** A full daily_reviews row (daily plan plus end-of-day reflection). */
export interface DailyPlan {
  id: string
  review_date: string
  objectives: string | null
  checklist: ChecklistItem[]
  preparation: string | null
  session_plan: string | null
  reflection: string | null
  updated_at: string
}

export type DailyPlanInput = Omit<DailyPlan, 'id' | 'updated_at'>

/** Per-day annotation in trading_calendar. Trade figures always come from the trades table. */
export interface CalendarDayNote {
  id: string
  calendar_date: string
  is_trading_day: boolean
  note: string | null
  rule_adherence_score: number | null
}

/* ---------- Phase 5: psychology, strategies, mistakes ---------- */

export const EMOTIONS = ['confidence', 'fear', 'greed', 'patience', 'frustration', 'discipline'] as const
export type Emotion = (typeof EMOTIONS)[number]
export const EMOTION_LABELS: Record<Emotion, string> = {
  confidence: 'Confidence',
  fear: 'Fear',
  greed: 'Greed',
  patience: 'Patience',
  frustration: 'Frustration',
  discipline: 'Discipline',
}
/** Emotions where a higher score is healthier (the others are better kept low). */
export const POSITIVE_EMOTIONS: Emotion[] = ['confidence', 'patience', 'discipline']

export const BEHAVIOUR_FLAGS = ['overtrading', 'revenge_trading', 'fomo'] as const
export type BehaviourFlag = (typeof BEHAVIOUR_FLAGS)[number]
export const FLAG_LABELS: Record<BehaviourFlag, string> = { overtrading: 'Overtrading', revenge_trading: 'Revenge trading', fomo: 'FOMO' }

export type PsychologyPhase = 'daily' | 'pre_trade' | 'post_trade'
export const PHASE_LABELS: Record<PsychologyPhase, string> = { daily: 'Daily journal', pre_trade: 'Before a trade', post_trade: 'After a trade' }

export interface PsychologyEntry extends Record<Emotion, number | null>, Record<BehaviourFlag, boolean> {
  id: string
  entry_date: string
  trade_id: string | null
  phase: PsychologyPhase
  observations: string | null
  created_at: string
  updated_at: string
}
export type PsychologyInput = Omit<PsychologyEntry, 'id' | 'created_at' | 'updated_at'>

export interface Strategy {
  id: string
  name: string
  description: string | null
  sessions: TradingSession[]
  pairs: string[]
  entry_conditions: string | null
  exit_conditions: string | null
  risk_rules: string | null
  checklist: string[]
  notes: string | null
  is_archived: boolean
  created_at: string
  updated_at: string
}
export type StrategyInput = Omit<Strategy, 'id' | 'created_at' | 'updated_at'>

export interface StrategyImage {
  id: string
  strategy_id: string
  storage_path: string
  caption: string | null
  position: number
  mime_type: string
  size_bytes: number
  created_at: string
  url?: string
}

export interface Mistake {
  id: string
  mistake_date: string
  trade_id: string | null
  category: string
  description: string | null
  cause: string | null
  financial_impact: number | null
  r_impact: number | null
  corrective_action: string | null
  is_repeat: boolean
  created_at: string
  updated_at: string
}
export type MistakeInput = Omit<Mistake, 'id' | 'created_at' | 'updated_at'>

export const MISTAKE_CATEGORIES = [
  'Entered too early',
  'Entered late / chased',
  'No stop-loss / moved stop',
  'Oversized position',
  'Closed winner too early',
  'Held loser too long',
  'Traded against plan',
  'Revenge trade',
  'Overtrading',
  'Ignored news',
  'Execution error',
]
