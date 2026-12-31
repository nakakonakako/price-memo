export function reorderIds(
  ids: string[],
  draggedId: string,
  beforeId: string | null,
): string[] {
  const without = ids.filter((id) => id !== draggedId)
  if (beforeId == null) return [...without, draggedId]
  const idx = without.indexOf(beforeId)
  if (idx < 0) return [...without, draggedId]
  return [...without.slice(0, idx), draggedId, ...without.slice(idx)]
}
