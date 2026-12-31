/** ドラッグを始めたときの1行の位置と高さ */
export type ReorderSlot = { id: string; top: number; height: number }

/**
 * ドラッグ中は行を transform でずらすため、位置は始めたときに一度だけ測る。
 * 隠れている行（高さ0）は並べ替えの対象にしない。
 */
export function measureSlots(
  ids: readonly string[],
  elements: ReadonlyMap<string, HTMLElement>,
): ReorderSlot[] {
  return ids.flatMap((id) => {
    const rect = elements.get(id)?.getBoundingClientRect()
    return rect && rect.height > 0
      ? [{ id, top: rect.top, height: rect.height }]
      : []
  })
}

/** 落とす位置を空けるための、各行の縦の移動量（px） */
export function reorderShifts(
  slots: readonly ReorderSlot[],
  draggedId: string,
  beforeId: string | null | undefined,
): Map<string, number> {
  const shifts = new Map<string, number>()
  const from = slots.findIndex((slot) => slot.id === draggedId)
  if (from < 0 || beforeId === undefined) return shifts
  const before =
    beforeId === null
      ? slots.length
      : slots.findIndex((slot) => slot.id === beforeId)
  if (before < 0) return shifts

  // 行の間隔も含めた、1行ぶんの送り
  const step = (index: number) =>
    index + 1 < slots.length
      ? slots[index + 1].top - slots[index].top
      : index > 0
        ? slots[index].top +
          slots[index].height -
          (slots[index - 1].top + slots[index - 1].height)
        : slots[index].height

  const dragged = step(from)
  let draggedShift = 0
  for (let i = from + 1; i < before; i++) {
    shifts.set(slots[i].id, -dragged)
    draggedShift += step(i)
  }
  for (let i = before; i < from; i++) {
    shifts.set(slots[i].id, dragged)
    draggedShift -= step(i)
  }
  shifts.set(draggedId, draggedShift)
  return shifts
}

/** 重なりきる少し手前で入れ替える。低いほうの行の高さに対する割合 */
const SWAP_MARGIN = 0.15

/**
 * つまんだ行の中心が center にあるとき、どの行の前に入るか（null は末尾）。
 *
 * 指やマウスの位置ではなく行の中心を、隣の行の「今見えている」中心と比べる。
 * 行のどこをつまんでも上下で同じだけ動かせば入れ替わり、入れ替わった直後に
 * 少し戻しただけでは元に戻らない。
 * current はいまの入る位置（まだ動かしていなければ undefined）、
 * scrolled は測ったあとに一覧が動いた量。
 */
export function insertBeforeAt(
  slots: readonly ReorderSlot[],
  draggedId: string,
  center: number,
  current: string | null | undefined,
  scrolled = 0,
): string | null {
  const from = slots.findIndex((slot) => slot.id === draggedId)
  const others = slots.filter((slot) => slot.id !== draggedId)
  if (from < 0) return null

  const currentIndex = others.findIndex((slot) => slot.id === current)
  let index =
    current === undefined
      ? from
      : currentIndex >= 0
        ? currentIndex
        : others.length

  const y = center - scrolled
  const draggedHeight = slots[from].height
  for (;;) {
    const shifts = reorderShifts(slots, draggedId, others[index]?.id ?? null)
    const middle = (slot: ReorderSlot) =>
      slot.top + (shifts.get(slot.id) ?? 0) + slot.height / 2
    const margin = (slot: ReorderSlot) =>
      Math.min(slot.height, draggedHeight) * SWAP_MARGIN

    const above = others[index - 1]
    const below = others[index]
    if (above && y < middle(above) + margin(above)) index -= 1
    else if (below && y > middle(below) - margin(below)) index += 1
    else return below?.id ?? null
  }
}
