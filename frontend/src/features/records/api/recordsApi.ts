import {
  assertRowsAffected,
  normalizeCreateRecordError,
  normalizeMutationError,
} from '@/lib/appError'
import { supabase } from '@/lib/supabase'
import { bumpRecordsRevision } from '@/lib/catalogSync'
import { ensureStore } from '@/features/stores/api/storesCache'
import type { PriceRecord, PriceRecordInput } from '../types'

function asNumber(value: unknown): number {
  return typeof value === 'number' ? value : Number(value)
}

function normalize(row: PriceRecord): PriceRecord {
  return {
    ...row,
    price: asNumber(row.price),
    amount: asNumber(row.amount),
    sort_order: asNumber(row.sort_order ?? 0),
  }
}

/** 1回の応答で返る行数の上限（Supabase の max_rows）と同じにする */
const PAGE_SIZE = 1000

/** 上限を超えた古い記録が黙って抜けないよう、最後のページまで読む */
async function listAllPages(
  folderIds: string[] | null,
): Promise<PriceRecord[]> {
  // 読んでいる間に記録が増えると、前のページの行がもう一度返る
  const records = new Map<string, PriceRecord>()
  for (let from = 0; ; from += PAGE_SIZE) {
    const rows = supabase.from('price_records').select('*')
    const { data, error } = await (
      folderIds ? rows.in('folder_id', folderIds) : rows
    )
      .order('recorded_at', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw error
    const page = (data ?? []) as PriceRecord[]
    for (const row of page) records.set(row.id, normalize(row))
    if (page.length < PAGE_SIZE) return [...records.values()]
  }
}

export async function listRecords(folderId: string): Promise<PriceRecord[]> {
  return listAllPages([folderId])
}

/** Records for a set of folders (e.g. shopping memo). Empty ids → []. */
export async function listRecordsForFolders(
  folderIds: string[],
): Promise<PriceRecord[]> {
  const ids = [...new Set(folderIds.filter(Boolean))]
  return ids.length === 0 ? [] : listAllPages(ids)
}

export async function listAllRecords(): Promise<PriceRecord[]> {
  return listAllPages(null)
}

export async function createRecord(
  input: PriceRecordInput,
): Promise<PriceRecord> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('ログインが必要です')

  const store = await ensureStore(input.store_name)
  if (!(input.price >= 0)) throw new Error('値段は0以上の数で入力してください')
  if (!(input.amount > 0)) throw new Error('内容量は0より大きい数で入力してください')

  const { data: maxRow } = await supabase
    .from('price_records')
    .select('sort_order')
    .eq('folder_id', input.folder_id)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  const sort_order = (maxRow?.sort_order ?? -1) + 1

  const { data, error } = await supabase
    .from('price_records')
    .insert({
      user_id: user.id,
      folder_id: input.folder_id,
      recorded_at: input.recorded_at,
      store_name: store,
      price: input.price,
      amount: input.amount,
      unit: input.unit,
      note: input.note?.trim() || null,
      receipt_item_id: null,
      sort_order,
    })
    .select()
    .single()

  if (error) throw normalizeCreateRecordError(error)
  bumpRecordsRevision()
  return normalize(data as PriceRecord)
}

export async function updateRecord(
  id: string,
  input: Omit<PriceRecordInput, 'folder_id'> & { folder_id?: string },
): Promise<PriceRecord> {
  const store = await ensureStore(input.store_name)
  if (!(input.price >= 0)) throw new Error('値段は0以上の数で入力してください')
  if (!(input.amount > 0)) throw new Error('内容量は0より大きい数で入力してください')

  const payload: Record<string, unknown> = {
    recorded_at: input.recorded_at,
    store_name: store,
    price: input.price,
    amount: input.amount,
    unit: input.unit,
    note: input.note?.trim() || null,
    updated_at: new Date().toISOString(),
  }
  if (input.folder_id) payload.folder_id = input.folder_id

  const { data, error } = await supabase
    .from('price_records')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) throw normalizeMutationError(error)
  bumpRecordsRevision()
  return normalize(data as PriceRecord)
}

export async function deleteRecord(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('price_records')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw normalizeMutationError(error)
  assertRowsAffected(data)
  bumpRecordsRevision()
}
