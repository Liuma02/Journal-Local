import { getSupabase } from '@/lib/supabase/client'
import type { TradeNote } from '@/types/domain'

export async function listTradeNotes(tradeId: string): Promise<TradeNote[]> {
  const { data, error } = await getSupabase().from('trade_notes').select('id, trade_id, body, created_at, updated_at').eq('trade_id', tradeId).order('created_at')
  if (error) throw error
  return (data ?? []) as TradeNote[]
}

export async function addTradeNote(tradeId: string, body: string): Promise<TradeNote> {
  const { data, error } = await getSupabase().from('trade_notes').insert({ trade_id: tradeId, body: body.trim() }).select('id, trade_id, body, created_at, updated_at').single()
  if (error) throw error
  return data as TradeNote
}

export async function updateTradeNote(id: string, body: string): Promise<void> {
  const { error } = await getSupabase().from('trade_notes').update({ body: body.trim() }).eq('id', id)
  if (error) throw error
}

export async function deleteTradeNote(id: string): Promise<void> {
  const { error } = await getSupabase().from('trade_notes').delete().eq('id', id)
  if (error) throw error
}
