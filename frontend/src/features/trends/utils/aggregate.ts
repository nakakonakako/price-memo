import type { PriceRecord, PriceUnit } from '@/features/records/types'
import {
  perHundredPrice,
  supportsPerHundred,
  unitLabel,
  unitPrice,
  unitsByUse,
} from '@/features/records/utils/unitPrice'

export type PriceBasis = 'per_unit' | 'per_100'

export type TrendPoint = {
  id: string
  date: string
  store: string
  value: number
  price: number
  amount: number
  unit: PriceUnit
}

export type StoreSummary = {
  store: string
  count: number
  avg: number
  min: number
}

export function dominantUnit(records: PriceRecord[]): PriceUnit | null {
  return unitsByUse(records)[0] ?? null
}

export function recordValue(
  record: PriceRecord,
  basis: PriceBasis,
): number | null {
  if (basis === 'per_100') {
    if (!supportsPerHundred(record.unit)) return null
    return perHundredPrice(record.price, record.amount, record.unit)
  }
  return unitPrice(record.price, record.amount)
}

export function toTrendPoints(
  records: PriceRecord[],
  unit: PriceUnit,
  basis: PriceBasis,
): TrendPoint[] {
  const points: TrendPoint[] = []
  for (const r of records) {
    if (r.unit !== unit) continue
    const value = recordValue(r, basis)
    if (value == null) continue
    points.push({
      id: r.id,
      date: r.recorded_at,
      store: r.store_name,
      value,
      price: r.price,
      amount: r.amount,
      unit: r.unit,
    })
  }
  return points.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    return a.store.localeCompare(b.store, 'ja')
  })
}

/** 時系列順に点を並べ、線で結ぶ Recharts 用データ */
export function toChronologicalChartData(
  points: TrendPoint[],
): { date: string; value: number; store: string }[] {
  return points.map((p) => ({
    date: p.date,
    value: p.value,
    store: p.store,
  }))
}

/**
 * グラフの横軸に出す日付。入りきる数だけを、最新の点から同じ間隔で選ぶ。
 * 年は、出すもののうち最初と、年が変わったところだけに付ける。出さない点は null
 */
export function dateAxisLabels(
  dates: string[],
  maxLabels: number,
): (string | null)[] {
  const step = Math.max(1, Math.ceil(dates.length / maxLabels))
  let previous = ''
  return dates.map((date, index) => {
    if ((dates.length - 1 - index) % step !== 0 || date === previous) return null
    const [year, month, day] = date.split('-')
    const sameYear = previous.startsWith(`${year}-`)
    previous = date
    const monthDay = `${Number(month)}/${Number(day)}`
    return sameYear ? monthDay : `${year}/${monthDay}`
  })
}

/** Recharts 用: 日付行 × 店舗列（欠けは null） */
export function toMultiStoreChartData(points: TrendPoint[]): {
  dates: string[]
  stores: string[]
  rows: Record<string, string | number | null>[]
} {
  const stores = [...new Set(points.map((p) => p.store))].sort((a, b) =>
    a.localeCompare(b, 'ja'),
  )
  const dates = [...new Set(points.map((p) => p.date))].sort()
  const rows = dates.map((date) => {
    const row: Record<string, string | number | null> = { date }
    for (const store of stores) {
      const matches = points.filter((p) => p.date === date && p.store === store)
      if (matches.length === 0) {
        row[store] = null
      } else {
        // 同日同店が複数なら平均
        row[store] =
          matches.reduce((sum, p) => sum + p.value, 0) / matches.length
      }
    }
    return row
  })
  return { dates, stores, rows }
}

export function summarizeByStore(points: TrendPoint[]): StoreSummary[] {
  const byStore = new Map<string, TrendPoint[]>()
  for (const p of points) {
    const list = byStore.get(p.store) ?? []
    list.push(p)
    byStore.set(p.store, list)
  }

  const summaries: StoreSummary[] = []
  for (const [store, list] of byStore) {
    const values = list.map((p) => p.value)
    summaries.push({
      store,
      count: list.length,
      avg: values.reduce((a, b) => a + b, 0) / values.length,
      min: Math.min(...values),
    })
  }

  return summaries.sort((a, b) => a.store.localeCompare(b.store, 'ja'))
}

export type FolderSummary = {
  folderId: string
  unit: PriceUnit
  basis: PriceBasis
  count: number
  avg: number
  min: number
}

/** 品目別の件数・平均・最安。単位が違う記録は混ぜず、別の行にする。件数の多い順 */
export function summarizeByFolder(records: PriceRecord[]): FolderSummary[] {
  const groups = new Map<string, PriceRecord[]>()
  for (const record of records) {
    const key = JSON.stringify([record.folder_id, record.unit])
    groups.set(key, [...(groups.get(key) ?? []), record])
  }
  const summaries: FolderSummary[] = []
  for (const [first, ...rest] of groups.values()) {
    const unit = first.unit
    const basis: PriceBasis = supportsPerHundred(unit) ? 'per_100' : 'per_unit'
    const values = toTrendPoints([first, ...rest], unit, basis).map(
      (point) => point.value,
    )
    if (values.length === 0) continue
    summaries.push({
      folderId: first.folder_id,
      unit,
      basis,
      count: values.length,
      avg: values.reduce((a, b) => a + b, 0) / values.length,
      min: Math.min(...values),
    })
  }
  return summaries.sort((a, b) => b.count - a.count)
}

export function priceBasisLabel(unit: PriceUnit, basis: PriceBasis): string {
  return basis === 'per_100'
    ? `円/100${unitLabel(unit)}`
    : `円/${unitLabel(unit)}`
}

export const STORE_COLORS = [
  '#1c1917',
  '#b45309',
  '#0f766e',
  '#1d4ed8',
  '#7c3aed',
  '#be123c',
  '#365314',
  '#9a3412',
]
