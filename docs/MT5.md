# MetaTrader 5

20 Point brings in MT5 trades in two ways. Both are on **Journal → MetaTrader 5**
(`/journal/mt5`). Each MT5 position becomes one trade, identified by the account
number and position id, so the same position is never added twice, whichever way it
arrives.

## 1. Report import (past history)

1. In MT5 open the History tab (Ctrl+T → History) and pick the period.
2. Right-click → Report → **HTML** or **Open XML** and save the file.
3. On the MetaTrader 5 page, set **Broker server time** (usually UTC+2, or UTC+3 in
   summer), drop the file, check the preview and press Import.

Only the report's **Positions** table is read. Report times are broker server time and
are converted to the time zone in Settings.

## 2. Live sync (new trades)

The **20 Point Sync** Expert Advisor (`public/mt5/TwentyPointSync.mq5`) runs in the MT5
terminal and sends each position to the `mt5-sync` Edge Function when a deal is added
(open, partial close, close). It also sends a heartbeat every 5 minutes so the page can
show Online or Offline.

Setup:

1. On the MetaTrader 5 page, name the account and press **Create sync key**. Copy the
   key; it is shown once.
2. Download the EA, put it in `MQL5/Experts` (File → Open Data Folder) and compile it in
   MetaEditor.
3. Tools → Options → Expert Advisors: allow WebRequest for
   `https://bitsepgswsahhmfxosqr.supabase.co`.
4. Attach the EA to one chart, allow Algo Trading and paste the key into `SyncKey`.

When it starts, the EA sends the last `BackfillDays` (default 90) days and any open
positions. MT5 must stay running, on a PC or a VPS.

**Security:**
- The EA only reads history. It never trades and never sends the MT5 password.
- Only a SHA-256 hash of the sync key is stored (`mt5_connections.key_hash`).
- A key is bound to the first MT5 account that uses it. Revoke it on the page.
- The Edge Function uses the service-role key that Supabase provides to it. That key is
  never in the app or the EA.

## What is stored

| Trade field | From MT5 |
|---|---|
| Pair | Symbol without broker suffix (`EURUSD.m` → `EURUSD`) |
| Date and times | Open and close time, converted to the user's time zone |
| Session | From the UTC hour of entry (Sydney 21–00, Asian 00–07, London 07–12, overlap 12–16, New York 16–21; DST not applied) |
| Entry and exit | Volume-weighted price of the opening and closing deals |
| Lots | Total opening volume |
| Stop loss and take profit | Live sync: at entry. Report: at close |
| P/L | Profit + commission + swap + fee (net), in the account currency |
| Fees | Commission + fee, shown as a positive cost |
| R | Price move ÷ distance from entry to stop. Left empty when there is no stop, or the stop is at or past break-even |
| Outcome | Win, loss or breakeven from net P/L. Open until fully closed |

Re-importing or re-syncing updates these fields. Strategy, notes, review, screenshots,
emotions and mistakes are never overwritten.

**Limits:**
- P/L is in the MT5 account's currency. If that differs from the base currency in
  Settings, it isn't converted.
- Netting-account reversals (in/out deals) are counted as closes.
- The server-time offset the EA sends is the current one. Deals from before a DST change
  in the backfill can be one hour off.
- The EA was written against the MQL5 API, but it hasn't been compiled or run in a real
  terminal here. The server side was tested end to end with simulated EA requests.
