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

/**
 * y の位置に落としたとき、どの行の前に入るか（null は末尾）。
 * scrolled は、測ったあとに一覧が動いた量。
 */
export function insertBeforeAt(
  slots: readonly ReorderSlot[],
  draggedId: string,
  y: number,
  scrolled = 0,
): string | null {
  const next = slots.find(
    (slot) =>
      slot.id !== draggedId && y < slot.top + scrolled + slot.height / 2,
  )
  return next?.id ?? null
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
