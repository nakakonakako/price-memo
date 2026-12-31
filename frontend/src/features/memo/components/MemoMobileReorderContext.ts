import { createContext, useContext } from 'react'

export type MemoReorderGesturePhase =
  | 'idle'
  | 'longPressPending'
  | 'dragging'

export type MobileReorderContextValue = {
  registerItem: (id: string, el: HTMLElement | null) => void
  /** 落とす位置を空けるための、その行の縦の移動量（px） */
  shiftOf: (id: string) => number
  activeId: string | null
  dragging: boolean
  gesturePhase: MemoReorderGesturePhase
  /** つまんだ行の場所を空けておく高さ（px） */
  activePlaceholderHeight: number | null
  requestStepMove: (
    folderId: string,
    direction: 'up' | 'down' | 'start' | 'end',
  ) => void
  announce: (message: string) => void
  cancelPendingLongPress: () => void
  isSwipeDeleteBlocked: () => boolean
  shouldSuppressCardClick: () => boolean
}

export const MobileReorderContext =
  createContext<MobileReorderContextValue | null>(null)

export function useMobileReorder() {
  const ctx = useContext(MobileReorderContext)
  if (!ctx) throw new Error('useMobileReorder must be used within provider')
  return ctx
}

export function useMobileReorderOptional() {
  return useContext(MobileReorderContext)
}
