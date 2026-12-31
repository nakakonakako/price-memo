import { describe, expect, it } from 'vitest'
import type { PriceRecord } from '@/features/records/types'
import { dateAxisLabels, priceBasisLabel, summarizeByFolder,
  yAxisWidthFor,
} from './aggregate'

function record(
  id: string,
  folderId: string,
  price: number,
  amount: number,
  unit: string,
): PriceRecord {
  return {
    id,
    user_id: 'u1',
    folder_id: folderId,
    store_name: '店A',
    price,
    amount,
    unit,
    recorded_at: '2026-01-01',
    note: null,
    receipt_item_id: null,
    label_image_path: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('summarizeByFolder', () => {
  it('keeps records with different units in separate rows', () => {
    const rows = summarizeByFolder([
      record('1', 'milk', 200, 1000, 'ml'),
      record('2', 'milk', 100, 2, '本'),
      record('3', 'milk', 300, 1000, 'ml'),
    ])

    expect(rows).toEqual([
      {
        folderId: 'milk',
        unit: 'ml',
        basis: 'per_100',
        count: 2,
        avg: 25,
        min: 20,
      },
      {
        folderId: 'milk',
        unit: '本',
        basis: 'per_unit',
        count: 1,
        avg: 50,
        min: 50,
      },
    ])
    expect(rows.map((row) => priceBasisLabel(row.unit, row.basis))).toEqual([
      '円/100ml',
      '円/本',
    ])
  })
})

describe('dateAxisLabels', () => {
  it('shows the year only on the first label and where it changes', () => {
    expect(
      dateAxisLabels(
        ['2025-11-03', '2025-12-20', '2026-01-05', '2026-01-05', '2026-02-10'],
        10,
      ),
    ).toEqual(['2025/11/3', '12/20', '2026/1/5', null, '2/10'])
  })

  it('keeps the latest date when there is no room for all', () => {
    expect(
      dateAxisLabels(['2025-11-03', '2025-12-20', '2026-01-05', '2026-02-10'], 2),
    ).toEqual([null, '2025/12/20', null, '2026/2/10'])
  })
})

describe('yAxisWidthFor', () => {
  it('keeps the usual width and widens for values of five digits or more', () => {
    expect(yAxisWidthFor([])).toBe(44)
    expect(yAxisWidthFor([82.9, 59])).toBe(44)
    expect(yAxisWidthFor([39800])).toBeGreaterThan(44)
    // 8,001 の上の目盛りは 10,000 になる
    expect(yAxisWidthFor([8001])).toBe(yAxisWidthFor([39800]))
  })
})
