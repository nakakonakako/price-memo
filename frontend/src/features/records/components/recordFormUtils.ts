import type { PriceRecord, PriceRecordInput, PriceUnit } from '../types'
import { todayISODate } from '../utils/unitPrice'

export type RecordFormState = {
  recorded_at: string
  store_name: string
  price: string
  amount: string
  unit: PriceUnit
  note: string
}

export function emptyRecordForm(): RecordFormState {
  return {
    recorded_at: todayISODate(),
    store_name: '',
    price: '',
    amount: '',
    unit: 'g',
    note: '',
  }
}

export function recordToFormState(record: PriceRecord): RecordFormState {
  return {
    recorded_at: record.recorded_at,
    store_name: record.store_name,
    price: String(record.price),
    amount: String(record.amount),
    unit: record.unit,
    note: record.note ?? '',
  }
}

/** Pre-fill a new record from an existing one (today's date, no receipt link). */
export function recordToCopyFormState(record: PriceRecord): RecordFormState {
  return {
    recorded_at: todayISODate(),
    store_name: record.store_name,
    price: String(record.price),
    amount: String(record.amount),
    unit: record.unit,
    note: record.note ?? '',
  }
}

export type RecordFormErrors = Partial<
  Record<'recorded_at' | 'store_name' | 'folder' | 'amount' | 'price', string>
>

/** 欄ごとの不備。見出しの横に出すので短く書く */
export function validateRecordForm(form: RecordFormState): RecordFormErrors {
  const errors: RecordFormErrors = {}
  const price = Number(form.price)
  const amount = Number(form.amount)
  if (!form.recorded_at) errors.recorded_at = '未入力です'
  if (!form.store_name.trim()) errors.store_name = '店を入力してください'
  if (!form.amount.trim()) errors.amount = '未入力です'
  else if (!Number.isFinite(amount) || amount <= 0)
    errors.amount = '0より大きい数で入力'
  if (!form.price.trim()) errors.price = '未入力です'
  else if (!Number.isInteger(price) || price < 0)
    errors.price = '0以上の整数で入力'
  return errors
}

/** validateRecordForm で不備がないことを確かめてから使う */
export function parseRecordForm(
  folderId: string,
  form: RecordFormState,
): PriceRecordInput {
  return {
    folder_id: folderId,
    recorded_at: form.recorded_at,
    store_name: form.store_name,
    price: Number(form.price),
    amount: Number(form.amount),
    unit: form.unit.trim(),
    note: form.note,
  }
}
