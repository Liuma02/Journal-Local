# Performance metric formulas

Implemented in `src/features/analytics/metrics.ts` and covered by `metrics.test.ts`.
Money (account currency, `pnl`) and R-multiples (`result_r`) are always computed and
shown separately.

**Closed trade:** outcome is `win`, `loss` or `breakeven`. `open` and `cancelled`
trades count toward *Total trades* but are excluded from every other statistic.
Trades are ordered by `trade_date`, then `entry_time`.

| Metric | Formula |
|---|---|
| Win rate | wins ÷ closed trades (breakevens are in the denominator) |
| Loss rate | losses ÷ closed trades |
| Gross profit / loss | sum of positive / negative `pnl` over closed trades |
| Net P/L | sum of `pnl` over closed trades |
| Total R | sum of `result_r` over closed trades |
| Profit factor | gross profit ÷ abs(gross loss). Shown as ∞ when there are profits and no losses, and as "—" when there are neither. |
| Average win / loss | mean `pnl` (or `result_r`) of winning / losing trades |
| Average planned R:R | mean `planned_rr` over all trades that recorded one |
| Average realised R | mean `result_r` over closed trades that recorded one |
| Expectancy (R) | win rate × avg win R − loss rate × abs(avg loss R) |
| Max drawdown | largest peak-to-trough fall of cumulative P/L (and separately of cumulative R). The running peak starts at 0, so an opening losing run counts. |
| Max drawdown % | drawdown ÷ peak balance, with the profile's starting balance as the base. Only shown when a starting balance is set. |
| Consecutive wins / losses | longest run of wins / losses. A breakeven ends both runs. |
| Equity curve | cumulative P/L and R after each closed trade |
| Daily / session performance | closed trades grouped by date or session: count, wins, losses, P/L, R, win rate |

## Breakdowns and charts (Phase 4, Analytics)

All breakdowns use **closed trades only** (win, loss, breakeven). Open and cancelled trades are
counted in "Total trades" but never in results. Money (`pnl`) and R (`result_r`) are always
reported separately.

| Metric | Formula |
|---|---|
| Group win rate | wins ÷ closed trades in the group |
| Group net P/L / net R | Σ pnl / Σ result_r over the group's closed trades |
| Group average R | Σ result_r ÷ closed trades in the group (a trade without R counts as 0) |
| Group profit factor | Σ positive pnl ÷ \|Σ negative pnl\|; ∞ with profits and no losses; — with neither |
| Average win / loss | mean pnl (and mean R) of winning / losing trades that recorded a value |
| Expectancy (R) | win rate × average winning R − loss rate × \|average losing R\| |
| Longest streaks | longest run of consecutive wins / losses in date-and-time order; a breakeven ends both |

Dimensions: currency pair, session ("No session" when blank), strategy ("No strategy"), ISO week
(Monday start, week 1 contains the first Thursday), calendar month, year, buy vs sell, day of week
(from the trade date), and rule adherence ("Not recorded" when blank).

**Win/loss distribution** counts closed trades with a recorded R by size of the result:
Loss ≥ 3R, Loss 2–3R, Loss 1–2R, Loss ≤ 1R, 0R, Win ≤ 1R, Win 1–2R, Win 2–3R, Win ≥ 3R
(magnitudes (0, 1], (1, 2], (2, 3), ≥ 3), so a full −1R stop-loss is "Loss ≤ 1R".

## Calendar (Phase 3)

| Metric | Formula |
|---|---|
| Day P/L / R | Σ over the day's closed trades |
| Green / red day | day net P/L > 0 / < 0 (net R when no P/L was recorded); days with only open trades are neither |
| Rule adherence score | mean over trades that recorded adherence: followed = 100, partly followed = 50, broken = 0 |

## Weekly goals (Phase 3)

Progress is computed from the week's trades (Monday–Sunday) against that week's own plan.
Only targets the user set are shown. Limits (max daily/weekly loss, trades per day, risk per trade)
report "Breached" when exceeded; cancelled trades do not count toward trades per day.
