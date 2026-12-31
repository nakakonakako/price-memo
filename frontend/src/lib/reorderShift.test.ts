import { describe, expect, it } from 'vitest'
import { insertBeforeAt, reorderShifts, type ReorderSlot } from './reorderShift'

// 間隔 4px、高さの違う3行
const slots: ReorderSlot[] = [
  { id: 'a', top: 0, height: 40 },
  { id: 'b', top: 44, height: 60 },
  { id: 'c', top: 108, height: 40 },
]

const shifts = (draggedId: string, beforeId: string | null | undefined) =>
  Object.fromEntries(reorderShifts(slots, draggedId, beforeId))

describe('insertBeforeAt', () => {
  // 高さ60・間隔4の同じ行が並ぶ
  const rows: ReorderSlot[] = ['a', 'b', 'c', 'd'].map((id, index) => ({
    id,
    top: index * 64,
    height: 60,
  }))
  const centerOf = (index: number) => index * 64 + 30

  it('needs the same distance upward and downward', () => {
    const start = centerOf(1)
    expect(insertBeforeAt(rows, 'b', start - 54, undefined)).toBe('c')
    expect(insertBeforeAt(rows, 'b', start - 56, undefined)).toBe('a')
    expect(insertBeforeAt(rows, 'b', start + 54, undefined)).toBe('c')
    expect(insertBeforeAt(rows, 'b', start + 56, undefined)).toBe('d')
  })

  it('does not swap back while the row rests on its new place', () => {
    const settled = centerOf(0)
    expect(insertBeforeAt(rows, 'b', settled, 'a')).toBe('a')
    expect(insertBeforeAt(rows, 'b', settled + 40, 'a')).toBe('a')
    expect(insertBeforeAt(rows, 'b', settled + 56, 'a')).toBe('c')
  })

  it('passes several rows in one move, to either end', () => {
    expect(insertBeforeAt(rows, 'a', 1000, undefined)).toBeNull()
    expect(insertBeforeAt(rows, 'd', -1000, undefined)).toBe('a')
    expect(insertBeforeAt(rows, 'd', -1000, null)).toBe('a')
  })

  it('settles even when a short row crosses a tall one', () => {
    expect(insertBeforeAt(slots, 'a', 74, undefined)).toBe('c')
    expect(insertBeforeAt(slots, 'a', 30, 'c')).toBe('b')
  })

  it('follows the list when it scrolls during the drag', () => {
    expect(insertBeforeAt(rows, 'b', centerOf(1) - 64, undefined, -64)).toBe(
      'c',
    )
  })
})

describe('reorderShifts', () => {
  it('moves the rows between the old and the new place by the dragged row', () => {
    expect(shifts('a', null)).toEqual({ a: 108, b: -44, c: -44 })
    expect(shifts('a', 'c')).toEqual({ a: 64, b: -44 })
    expect(shifts('c', 'a')).toEqual({ c: -108, a: 44, b: 44 })
  })

  it('leaves everything in place on the original position or over the trash', () => {
    expect(shifts('b', 'c')).toEqual({ b: 0 })
    expect(shifts('b', undefined)).toEqual({})
  })
})
