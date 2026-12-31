import { describe, expect, it } from 'vitest'
import type { PriceRecord } from '@/features/records/types'
import { priceBasisLabel, summarizeByGroup } from './aggregate'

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

describe('summarizeByGroup', () => {
  it('keeps records with different units in separate rows', () => {
    const rows = summarizeByGroup(
      [
        record('1', 'milk', 200, 1000, 'ml'),
        record('2', 'milk', 100, 2, '本'),
        record('3', 'milk', 300, 1000, 'ml'),
      ],
      (r) => r.folder_id,
    )

    expect(rows).toEqual([
      {
        group: 'milk',
        unit: 'ml',
        basis: 'per_100',
        count: 2,
        avg: 25,
        min: 20,
      },
      {
        group: 'milk',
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
