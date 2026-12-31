import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DragEndResult, TrashDragPayload } from './types'
import { Trash2 } from 'lucide-react'
import {
  insertBeforeAt,
  measureSlots,
  reorderShifts,
  type ReorderSlot,
} from '@/lib/reorderShift'
import { TrashDragContext, useTrashDrag } from './TrashDragContext'

function listKey(kind: TrashDragPayload['kind'], scope?: string) {
  return scope ? `${kind}:${scope}` : kind
}

function keyForPayload(payload: TrashDragPayload) {
  return listKey(payload.kind)
}

type Props = {
  children: ReactNode
  onDragEnd: (result: DragEndResult) => void | Promise<void>
}

export function TrashDragProvider({ children, onDragEnd }: Props) {
  const trashRef = useRef<HTMLDivElement>(null)
  const payloadRef = useRef<TrashDragPayload | null>(null)
  const itemElsRef = useRef(new Map<string, HTMLElement>())
  const listsRef = useRef(new Map<string, string[]>())
  const slotsRef = useRef<ReorderSlot[]>([])

  const [dragging, setDragging] = useState(false)
  const [dragOverTrash, setDragOverTrash] = useState(false)
  const [shifts, setShifts] = useState<ReadonlyMap<string, number>>(new Map())
  const insertBeforeIdRef = useRef<string | null | undefined>(undefined)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeKind, setActiveKind] = useState<TrashDragPayload['kind'] | null>(
    null,
  )

  const setInsertTarget = useCallback((next: string | null | undefined) => {
    insertBeforeIdRef.current = next
    setShifts(
      reorderShifts(slotsRef.current, payloadRef.current?.id ?? '', next),
    )
  }, [])

  const isOverTrash = useCallback((x: number, y: number) => {
    const el = trashRef.current
    if (!el) return false
    const rect = el.getBoundingClientRect()
    return (
      x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
    )
  }, [])

  const resolveInsertBefore = useCallback((center: number): string | null => {
    const draggedId = payloadRef.current?.id ?? ''
    const slots = slotsRef.current
    const start = slots.find((slot) => slot.id === draggedId)?.top
    const now = itemElsRef.current.get(draggedId)?.getBoundingClientRect().top
    const scrolled = start == null || now == null ? 0 : now - start
    return insertBeforeAt(
      slots,
      draggedId,
      center,
      insertBeforeIdRef.current,
      scrolled,
    )
  }, [])

  const beginDrag = useCallback(
    (payload: TrashDragPayload) => {
      payloadRef.current = payload
      slotsRef.current = measureSlots(
        listsRef.current.get(keyForPayload(payload)) ?? [],
        itemElsRef.current,
      )
      setActiveId(payload.id)
      setActiveKind(payload.kind)
      setDragging(true)
      setDragOverTrash(false)
      setInsertTarget(undefined)
    },
    [setInsertTarget],
  )

  const moveDrag = useCallback(
    (x: number, y: number, itemCenterY: number) => {
      const over = isOverTrash(x, y)
      setDragOverTrash(over)
      if (over) {
        setInsertTarget(undefined)
        return
      }
      const payload = payloadRef.current
      if (!payload) {
        setInsertTarget(undefined)
        return
      }
      setInsertTarget(resolveInsertBefore(itemCenterY))
    },
    [isOverTrash, resolveInsertBefore, setInsertTarget],
  )

  const finishDrag = useCallback(
    async (x: number, y: number) => {
      const payload = payloadRef.current
      const over = isOverTrash(x, y)
      const before = insertBeforeIdRef.current
      payloadRef.current = null
      setDragging(false)
      setDragOverTrash(false)
      setInsertTarget(undefined)
      setActiveId(null)
      setActiveKind(null)
      if (!payload) return
      if (over) {
        await onDragEnd({ action: 'delete', payload })
        return
      }
      if (before !== undefined) {
        await onDragEnd({ action: 'reorder', payload, beforeId: before })
        return
      }
      await onDragEnd({ action: 'cancel', payload })
    },
    [isOverTrash, onDragEnd, setInsertTarget],
  )

  const cancelDrag = useCallback(() => {
    const payload = payloadRef.current
    payloadRef.current = null
    setDragging(false)
    setDragOverTrash(false)
    setInsertTarget(undefined)
    setActiveId(null)
    setActiveKind(null)
    if (payload) void onDragEnd({ action: 'cancel', payload })
  }, [onDragEnd, setInsertTarget])

  const registerItem = useCallback((id: string, el: HTMLElement | null) => {
    if (el) itemElsRef.current.set(id, el)
    else itemElsRef.current.delete(id)
  }, [])

  const registerList = useCallback(
    (kind: TrashDragPayload['kind'], ids: string[], scope?: string) => {
      listsRef.current.set(listKey(kind, scope), ids)
    },
    [],
  )

  const shiftOf = useCallback((id: string) => shifts.get(id) ?? 0, [shifts])

  const value = useMemo(
    () => ({
      dragging,
      dragOverTrash,
      shiftOf,
      activeId,
      activeKind,
      trashRef,
      beginDrag,
      moveDrag,
      endDrag: finishDrag,
      cancelDrag,
      registerItem,
      registerList,
    }),
    [
      dragging,
      dragOverTrash,
      shiftOf,
      activeId,
      activeKind,
      trashRef,
      beginDrag,
      moveDrag,
      finishDrag,
      cancelDrag,
      registerItem,
      registerList,
    ],
  )

  return (
    <TrashDragContext.Provider value={value}>
      {children}
    </TrashDragContext.Provider>
  )
}

/** ドラッグ中だけ、親（position: relative）の全面に重ねて出す削除先 */
export function MemoTrashZone() {
  const { trashRef, dragOverTrash, dragging } = useTrashDrag()

  return (
    <div
      ref={trashRef}
      aria-label="ゴミ箱"
      aria-hidden={!dragging}
      className={`absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 rounded-[var(--rm-radius-panel)] border-2 border-dashed text-sm font-bold transition-opacity duration-150 ${
        dragging ? 'opacity-100' : 'pointer-events-none opacity-0'
      } ${
        dragOverTrash
          ? 'border-[var(--rm-danger)] bg-[var(--rm-danger-subtle)] text-[var(--rm-danger)]'
          : 'border-[var(--rm-border)] bg-[var(--rm-surface-subtle)] text-[var(--rm-text-secondary)]'
      }`}
    >
      <Trash2 aria-hidden="true" className="h-8 w-8" />
      ここに落とすとメモから外れます
    </div>
  )
}
