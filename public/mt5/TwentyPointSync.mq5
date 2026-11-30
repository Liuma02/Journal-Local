//+------------------------------------------------------------------+
//| 20 Point Sync                                                    |
//| Sends your MetaTrader 5 trades to your 20 Point journal.         |
//|                                                                  |
//| It only READS your trade history. It never opens, changes or     |
//| closes a trade, and it never sends your MT5 password.            |
//|                                                                  |
//| Setup:                                                           |
//|  1. Tools > Options > Expert Advisors: tick "Allow WebRequest    |
//|     for listed URL" and add https://bitsepgswsahhmfxosqr.supabase.co
//|  2. Attach this EA to any one chart and paste your sync key.     |
//|  3. Keep MT5 running (PC or VPS). New trades sync in seconds.    |
//+------------------------------------------------------------------+
#property copyright   "20 Point Fund Managers"
#property version     "1.00"
#property description "Sends your MT5 trades to your 20 Point journal. Read-only: it never trades."

input string SyncKey          = "";   // Sync key from 20 Point (Journal > MetaTrader 5)
input int    BackfillDays     = 90;   // Days of history to send when the EA starts
input int    HeartbeatMinutes = 5;    // How often to report "online" when there are no trades
input string SyncUrl          = "https://bitsepgswsahhmfxosqr.supabase.co/functions/v1/mt5-sync";

ulong    g_queue[];          // position ids waiting to be sent
bool     g_backfilled = false;
datetime g_nextTry    = 0;   // back-off after a failed request
datetime g_lastBeat   = 0;
bool     g_stopped    = false;
int      g_lastError  = 0;
string   g_status     = "starting";

//+------------------------------------------------------------------+
int OnInit()
  {
   if(StringLen(SyncKey) < 20)
     {
      Alert("20 Point Sync: paste your sync key into the EA inputs (20 Point > Journal > MetaTrader 5).");
      return(INIT_PARAMETERS_INCORRECT);
     }
   EventSetTimer(5);
   ShowStatus("starting, sending the last " + IntegerToString(BackfillDays) + " days");
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

//+------------------------------------------------------------------+
//| A deal was added: queue its position so the whole position is    |
//| sent (opening deal, partial closes and final close).             |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
  {
   if(trans.type != TRADE_TRANSACTION_DEAL_ADD)
      return;
   ulong pos = trans.position;
   if(pos == 0 && HistoryDealSelect(trans.deal))
      pos = (ulong)HistoryDealGetInteger(trans.deal, DEAL_POSITION_ID);
   Queue(pos);
  }

void OnTimer()
  {
   if(g_stopped || TimeLocal() < g_nextTry)
      return;
   if(!g_backfilled)
     {
      g_backfilled = QueueHistory();
      return;
     }
   if(ArraySize(g_queue) > 0)
     {
      SendBatch();
      return;
     }
   if(TimeLocal() - g_lastBeat >= HeartbeatMinutes * 60)
     {
      string resp;
      int code = Post("[]", resp);
      if(Handle(code, resp, 0))
         g_lastBeat = TimeLocal();
     }
  }

//+------------------------------------------------------------------+
void Queue(ulong pos)
  {
   if(pos == 0)
      return;
   int n = ArraySize(g_queue);
   for(int i = 0; i < n; i++)
      if(g_queue[i] == pos)
         return;
   ArrayResize(g_queue, n + 1, 256);
   g_queue[n] = pos;
  }

// History of the last BackfillDays days, plus positions that are open now.
bool QueueHistory()
  {
   datetime to = TimeCurrent() + 86400;
   datetime from = TimeCurrent() - (datetime)MathMax(1, BackfillDays) * 86400;
   if(!HistorySelect(from, to))
      return(false);
   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
     {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0)
         continue;
      long type = HistoryDealGetInteger(ticket, DEAL_TYPE);
      if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
         continue;
      Queue((ulong)HistoryDealGetInteger(ticket, DEAL_POSITION_ID));
     }
   for(int i = PositionsTotal() - 1; i >= 0; i--)
      if(PositionGetTicket(i) > 0)
         Queue((ulong)PositionGetInteger(POSITION_IDENTIFIER));
   ShowStatus("sending " + IntegerToString(ArraySize(g_queue)) + " positions");
   return(true);
  }

// Sends up to 100 positions with all their deals.
void SendBatch()
  {
   int n = MathMin(ArraySize(g_queue), 100);
   string deals = "";
   int count = 0;
   for(int i = 0; i < n; i++)
     {
      if(!HistorySelectByPosition(g_queue[i]))
         continue;
      int total = HistoryDealsTotal();
      for(int j = 0; j < total; j++)
        {
         ulong t = HistoryDealGetTicket(j);
         if(t == 0)
            continue;
         long type = HistoryDealGetInteger(t, DEAL_TYPE);
         if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
            continue;
         if(count > 0)
            deals += ",";
         deals += DealJson(t);
         count++;
        }
     }
   string resp;
   int code = Post("[" + deals + "]", resp);
   if(Handle(code, resp, n))
     {
      ArrayRemove(g_queue, 0, n);
      g_lastBeat = TimeLocal();
     }
  }

string DealJson(ulong t)
  {
   string sym = HistoryDealGetString(t, DEAL_SYMBOL);
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   if(digits <= 0)
      digits = 6;
   return("{\"ticket\":" + IntegerToString((long)t) +
          ",\"position_id\":" + IntegerToString(HistoryDealGetInteger(t, DEAL_POSITION_ID)) +
          ",\"time_msc\":" + IntegerToString(HistoryDealGetInteger(t, DEAL_TIME_MSC)) +
          ",\"type\":" + IntegerToString(HistoryDealGetInteger(t, DEAL_TYPE)) +
          ",\"entry\":" + IntegerToString(HistoryDealGetInteger(t, DEAL_ENTRY)) +
          ",\"symbol\":\"" + Escape(sym) + "\"" +
          ",\"volume\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_VOLUME), 4) +
          ",\"price\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_PRICE), digits) +
          ",\"sl\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_SL), digits) +
          ",\"tp\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_TP), digits) +
          ",\"commission\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_COMMISSION), 2) +
          ",\"swap\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_SWAP), 2) +
          ",\"fee\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_FEE), 2) +
          ",\"profit\":" + DoubleToString(HistoryDealGetDouble(t, DEAL_PROFIT), 2) + "}");
  }

string AccountJson()
  {
   long offset = (long)(TimeTradeServer() - TimeGMT());
   return("{\"login\":" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) +
          ",\"server\":\"" + Escape(AccountInfoString(ACCOUNT_SERVER)) + "\"" +
          ",\"company\":\"" + Escape(AccountInfoString(ACCOUNT_COMPANY)) + "\"" +
          ",\"currency\":\"" + Escape(AccountInfoString(ACCOUNT_CURRENCY)) + "\"" +
          ",\"server_offset_sec\":" + IntegerToString(offset) + "}");
  }

string Escape(string s)
  {
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   return(s);
  }

int Post(string dealsJson, string &resp)
  {
   string body = "{\"account\":" + AccountJson() + ",\"deals\":" + dealsJson + "}";
   char data[];
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0)
      ArrayResize(data, len - 1);   // drop the terminating zero
   char result[];
   string resultHeaders;
   string headers = "Content-Type: application/json\r\nX-Sync-Key: " + SyncKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", SyncUrl, headers, 20000, data, result, resultHeaders);
   g_lastError = GetLastError();   // read now: converting an empty reply below overwrites it
   resp = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return(code);
  }

// Returns true when the server accepted the request.
bool Handle(int code, string resp, int positions)
  {
   if(code == 200)
     {
      if(positions > 0)
         ShowStatus("synced " + IntegerToString(positions) + " positions at " + TimeToString(TimeLocal(), TIME_MINUTES));
      else
         ShowStatus("online, last check " + TimeToString(TimeLocal(), TIME_MINUTES));
      return(true);
     }
   if(code == -1)
     {
      int err = g_lastError;
      if(err == 4014)
        {
         ShowStatus("blocked: add " + SyncUrl + " to Tools > Options > Expert Advisors > Allow WebRequest");
         g_nextTry = TimeLocal() + 60;
        }
      else
        {
         ShowStatus("offline (error " + IntegerToString(err) + "), retrying");
         g_nextTry = TimeLocal() + 30;
        }
      return(false);
     }
   if(code == 401 || code == 403)
     {
      ShowStatus("stopped: " + resp);
      Alert("20 Point Sync stopped: " + resp);
      g_stopped = true;
      return(false);
     }
   ShowStatus("server error " + IntegerToString(code) + ", retrying: " + resp);
   g_nextTry = TimeLocal() + 60;
   return(false);
  }

void ShowStatus(string s)
  {
   g_status = s;
   Comment("20 Point Sync: " + s);
   Print("20 Point Sync: ", s);
  }
//+------------------------------------------------------------------+
