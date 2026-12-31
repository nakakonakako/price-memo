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
  it('uses the middle of each row as it was when the drag started', () => {
    expect(insertBeforeAt(slots, 'c', 10)).toBe('a')
    expect(insertBeforeAt(slots, 'c', 30)).toBe('b')
    expect(insertBeforeAt(slots, 'a', 80)).toBe('c')
    expect(insertBeforeAt(slots, 'a', 140)).toBeNull()
  })

  it('follows the list when it scrolls during the drag', () => {
    expect(insertBeforeAt(slots, 'c', 10, -44)).toBe('b')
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
