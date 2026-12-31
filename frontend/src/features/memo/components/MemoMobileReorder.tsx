import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import {
  MobileReorderContext,
  useMobileReorder,
  type MemoReorderGesturePhase,
} from './MemoMobileReorderContext'
import {
  insertBeforeAt,
  measureSlots,
  reorderShifts,
  type ReorderSlot,
} from '@/lib/reorderShift'
import {
  edgeScrollSpeed,
  isInteractiveReorderTarget,
  isReorderGripTarget,
  shouldCancelLongPress,
  startsGripDrag,
  MEMO_REORDER_LONG_PRESS_MS,
} from './memoMobileReorderGesture'

type ProviderProps = {
  children: ReactNode
  folderIds: string[]
  disabled?: boolean
  onCommit: (draggedId: string, beforeId: string | null) => void | Promise<void>
  onAnnounce?: (message: string) => void
}

type CardGestureApi = {
  attachCardGesture: (
    folderId: string,
    surfaceEl: HTMLElement,
    cardEl: HTMLElement,
  ) => void
  detachCardGesture: (folderId: string, surfaceEl: HTMLElement) => void
}

const CardGestureContext = createContext<CardGestureApi | null>(null)

export function MemoMobileReorderProvider({
  children,
  folderIds,
  disabled = false,
  onCommit,
  onAnnounce,
}: ProviderProps) {
  const itemElsRef = useRef(new Map<string, HTMLElement>())
  const idsRef = useRef(folderIds)
  useEffect(() => {
    idsRef.current = folderIds
  }, [folderIds])

  const [dragging, setDragging] = useState(false)
  const draggingRef = useRef(false)
  useEffect(() => {
    draggingRef.current = dragging
  }, [dragging])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [gesturePhase, setGesturePhase] =
    useState<MemoReorderGesturePhase>('idle')
  const [activePlaceholderHeight, setActivePlaceholderHeight] = useState<
    number | null
  >(null)
  const [shifts, setShifts] = useState<ReadonlyMap<string, number>>(new Map())
  const slotsRef = useRef<ReorderSlot[]>([])
  const [liftPreview, setLiftPreview] = useState<{
    top: number
    left: number
    width: number
    height: number
  } | null>(null)
  /** 指に付いて動く、つまんだ行の写し */
  const liftContentRef = useRef<Node | null>(null)
  const insertBeforeIdRef = useRef<string | null | undefined>(undefined)
  const suppressClickUntilRef = useRef(0)
  /** 開いていた行を畳んでもページの長さを変えず、ほかの行を動かさないための余白 */
  const [trailingSpace, setTrailingSpace] = useState(0)
  /** 指と、つまんだ行の中心のずれ */
  const fingerBiasRef = useRef(0)
  const edgeScrollFrameRef = useRef<number | null>(null)

  // ドラッグ中に保存の関数が作り直されても、つまんでいる操作を取り消さない
  const onCommitRef = useRef(onCommit)
  useEffect(() => {
    onCommitRef.current = onCommit
  }, [onCommit])

  const setInsertTarget = useCallback(
    (next: string | null | undefined, draggedId = '') => {
      insertBeforeIdRef.current = next
      setShifts(reorderShifts(slotsRef.current, draggedId, next))
    },
    [],
  )

  const registerItem = useCallback((id: string, el: HTMLElement | null) => {
    if (el) itemElsRef.current.set(id, el)
    else itemElsRef.current.delete(id)
  }, [])

  const resolveInsertBefore = useCallback(
    (y: number, draggedId: string): string | null => {
      const slots = slotsRef.current
      const start = slots.find((slot) => slot.id === draggedId)?.top
      const now = itemElsRef.current.get(draggedId)?.getBoundingClientRect().top
      const scrolled = start == null || now == null ? 0 : now - start
      return insertBeforeAt(
        slots,
        draggedId,
        y - fingerBiasRef.current,
        insertBeforeIdRef.current,
        scrolled,
      )
    },
    [],
  )

  const finishDrag = useCallback(
    async (draggedId: string) => {
      const before = insertBeforeIdRef.current
      setDragging(false)
      setActiveId(null)
      setGesturePhase('idle')
      setActivePlaceholderHeight(null)
      setTrailingSpace(0)
      setInsertTarget(undefined)
      setLiftPreview(null)
      suppressClickUntilRef.current = Date.now() + 400
      if (before === undefined) return
      await onCommitRef.current(draggedId, before)
    },
    [setInsertTarget],
  )

  const cancelDrag = useCallback(() => {
    setDragging(false)
    setActiveId(null)
    setGesturePhase('idle')
    setActivePlaceholderHeight(null)
    setTrailingSpace(0)
    setInsertTarget(undefined)
    setLiftPreview(null)
    suppressClickUntilRef.current = Date.now() + 400
  }, [setInsertTarget])

  const touchSessionRef = useRef({
    folderId: '',
    cardEl: null as HTMLElement | null,
    /** 触れていなければ null。iPhone では指の番号が負にもなるので、数で表さない */
    touchId: null as number | null,
    startX: 0,
    startY: 0,
    touchStartAt: 0,
    lastClientY: 0,
    longPressTimer: null as ReturnType<typeof setTimeout> | null,
    dragActive: false,
    fromGrip: false,
    offsetY: 0,
    height: 0,
    width: 0,
  })

  const clearLongPressTimer = useCallback(() => {
    const s = touchSessionRef.current
    if (s.longPressTimer != null) {
      clearTimeout(s.longPressTimer)
      s.longPressTimer = null
    }
  }, [])

  const documentTouchHandlersRef = useRef<{
    move: (e: TouchEvent) => void
    end: (e: TouchEvent) => void
    cancel: (e: TouchEvent) => void
  } | null>(null)
  const documentTouchTrackingRef = useRef(false)

  const detachDocumentTouchTracking = useCallback(() => {
    if (!documentTouchTrackingRef.current) return
    documentTouchTrackingRef.current = false
    const handlers = documentTouchHandlersRef.current
    if (!handlers) return
    document.removeEventListener('touchmove', handlers.move, true)
    document.removeEventListener('touchend', handlers.end, true)
    document.removeEventListener('touchcancel', handlers.cancel, true)
    documentTouchHandlersRef.current = null
  }, [])

  const resetTouchSession = useCallback(() => {
    clearLongPressTimer()
    detachDocumentTouchTracking()
    touchSessionRef.current = {
      folderId: '',
      cardEl: null,
      touchId: null,
      startX: 0,
      startY: 0,
      touchStartAt: 0,
      lastClientY: 0,
      longPressTimer: null,
      dragActive: false,
      fromGrip: false,
      offsetY: 0,
      height: 0,
      width: 0,
    }
    setGesturePhase('idle')
  }, [clearLongPressTimer, detachDocumentTouchTracking])

  const cancelPendingLongPress = useCallback(() => {
    if (touchSessionRef.current.dragActive) return
    clearLongPressTimer()
    touchSessionRef.current.touchId = null
    setGesturePhase('idle')
  }, [clearLongPressTimer])

  const isSwipeDeleteBlocked = useCallback(() => {
    return touchSessionRef.current.dragActive || draggingRef.current
  }, [])

  const shouldSuppressCardClick = useCallback(() => {
    return Date.now() < suppressClickUntilRef.current
  }, [])

  const syncLiftPreview = useCallback(
    (cardEl: HTMLElement, clientY: number) => {
      const s = touchSessionRef.current
      setLiftPreview({
        left: cardEl.getBoundingClientRect().left,
        top: clientY - s.offsetY,
        width: s.width,
        height: s.height,
      })
    },
    [],
  )

  const attachLiftContent = useCallback((el: HTMLElement | null) => {
    if (el && liftContentRef.current) el.replaceChildren(liftContentRef.current)
  }, [])

  // ほかの行の大きさは変えない。並びがそのまま残り、つまんだ行も指の下から動かない
  const activateDragFromLongPress = useCallback(
    (folderId: string, cardEl: HTMLElement, clientY: number) => {
      const rect = cardEl.getBoundingClientRect()
      const summary = cardEl.querySelector<HTMLElement>(
        '[data-memo-card-summary]',
      )
      const isExpanded = cardEl.querySelector('form') != null
      // 開いている行は、見出しと単価だけに畳んで動かす（2px は枠線のぶん）
      const height =
        isExpanded && summary
          ? summary.getBoundingClientRect().height + 2
          : rect.height
      const content = summary?.cloneNode(true) as HTMLElement | undefined
      content?.querySelectorAll('button').forEach((button) => button.remove())
      content
        ?.querySelector('[data-memo-compact-title]')
        ?.removeAttribute('data-memo-compact-title')
      liftContentRef.current = content ?? null

      const s = touchSessionRef.current
      s.dragActive = true
      s.offsetY = Math.min(Math.max(clientY - rect.top, 0), height)
      s.lastClientY = clientY
      s.height = height
      s.width = rect.width
      fingerBiasRef.current = s.offsetY - height / 2
      flushSync(() => {
        setGesturePhase('dragging')
        setDragging(true)
        setActiveId(folderId)
        setActivePlaceholderHeight(height)
        setTrailingSpace(rect.height - height)
      })
      slotsRef.current = measureSlots(idsRef.current, itemElsRef.current)
      syncLiftPreview(cardEl, clientY)
    },
    [syncLiftPreview],
  )

  /** 画面の端まで動かしたら、その先の行が見えるようにスクロールし続ける */
  const runEdgeScroll = useCallback(
    function step() {
      edgeScrollFrameRef.current = null
      const s = touchSessionRef.current
      if (!s.dragActive) return
      const speed = edgeScrollSpeed(s.lastClientY, s.startY, window.innerHeight)
      if (speed === 0) return
      window.scrollBy(0, speed)
      setInsertTarget(
        resolveInsertBefore(s.lastClientY, s.folderId),
        s.folderId,
      )
      edgeScrollFrameRef.current = requestAnimationFrame(step)
    },
    [resolveInsertBefore, setInsertTarget],
  )

  const moveActiveDrag = useCallback(
    (clientY: number) => {
      const s = touchSessionRef.current
      if (!s.dragActive || !s.folderId || !s.cardEl) return
      s.lastClientY = clientY
      setInsertTarget(resolveInsertBefore(clientY, s.folderId), s.folderId)
      syncLiftPreview(s.cardEl, clientY)
      if (edgeScrollFrameRef.current == null) runEdgeScroll()
    },
    [resolveInsertBefore, runEdgeScroll, setInsertTarget, syncLiftPreview],
  )

  const endActiveDrag = useCallback(async () => {
    const s = touchSessionRef.current
    if (!s.dragActive || !s.folderId) {
      resetTouchSession()
      return
    }
    const folderId = s.folderId
    resetTouchSession()
    await finishDrag(folderId)
  }, [finishDrag, resetTouchSession])

  const cancelActiveDrag = useCallback(() => {
    if (touchSessionRef.current.dragActive) cancelDrag()
    resetTouchSession()
  }, [cancelDrag, resetTouchSession])

  const cardBindingsRef = useRef(
    new Map<
      string,
      {
        surfaceEl: HTMLElement
        cardEl: HTMLElement
        handlers: {
          touchstart: (e: TouchEvent) => void
        }
      }
    >(),
  )

  const attachDocumentTouchTracking = useCallback(() => {
    if (documentTouchTrackingRef.current) return

    const onDocumentTouchMove = (e: TouchEvent) => {
      const s = touchSessionRef.current
      if (s.touchId === null) return

      const touch = Array.from(e.touches).find(
        (t) => t.identifier === s.touchId,
      )
      if (!touch) {
        const stillTracked = Array.from(e.touches).some(
          (t) => t.identifier === s.touchId,
        )
        if (!stillTracked) {
          if (s.dragActive) cancelActiveDrag()
          else resetTouchSession()
        }
        return
      }

      s.lastClientY = touch.clientY
      const dx = touch.clientX - s.startX
      const dy = touch.clientY - s.startY

      if (!s.dragActive && s.cardEl && s.fromGrip && startsGripDrag(dx, dy)) {
        // つまみは長押しを待たない。スクロールしない場所なので、動かせば並べ替え
        clearLongPressTimer()
        activateDragFromLongPress(s.folderId, s.cardEl, s.startY)
      }

      if (!s.dragActive) {
        if (shouldCancelLongPress(dx, dy)) {
          cancelPendingLongPress()
          resetTouchSession()
        }
        return
      }

      if (!e.cancelable) {
        cancelActiveDrag()
        return
      }

      e.preventDefault()
      moveActiveDrag(touch.clientY)
    }

    const onDocumentTouchEnd = (e: TouchEvent) => {
      const s = touchSessionRef.current
      if (s.touchId === null) return
      const endedTouch = Array.from(e.changedTouches).find(
        (t) => t.identifier === s.touchId,
      )
      if (endedTouch != null) {
        clearLongPressTimer()
        if (s.dragActive) {
          void endActiveDrag()
        } else {
          resetTouchSession()
        }
        return
      }
      const stillTracked = Array.from(e.touches).some(
        (t) => t.identifier === s.touchId,
      )
      if (!stillTracked) {
        clearLongPressTimer()
        if (s.dragActive) cancelActiveDrag()
        else resetTouchSession()
      }
    }

    const onDocumentTouchCancel = () => {
      clearLongPressTimer()
      if (touchSessionRef.current.dragActive) cancelActiveDrag()
      else resetTouchSession()
    }

    const handlers = {
      move: onDocumentTouchMove,
      end: onDocumentTouchEnd,
      cancel: onDocumentTouchCancel,
    }
    documentTouchHandlersRef.current = handlers
    document.addEventListener('touchmove', handlers.move, {
      capture: true,
      passive: false,
    })
    document.addEventListener('touchend', handlers.end, { capture: true })
    document.addEventListener('touchcancel', handlers.cancel, { capture: true })
    documentTouchTrackingRef.current = true
  }, [
    activateDragFromLongPress,
    cancelActiveDrag,
    cancelPendingLongPress,
    clearLongPressTimer,
    endActiveDrag,
    moveActiveDrag,
    resetTouchSession,
  ])

  const attachCardGesture = useCallback(
    (folderId: string, surfaceEl: HTMLElement, cardEl: HTMLElement) => {
      if (disabled) return

      const existingKey = `${folderId}:${surfaceEl}`
      const existing = cardBindingsRef.current.get(existingKey)
      if (existing) {
        const { handlers } = existing
        surfaceEl.removeEventListener('touchstart', handlers.touchstart)
        cardBindingsRef.current.delete(existingKey)
      }

      const onTouchStart = (e: TouchEvent) => {
        if (disabled) return

        const session = touchSessionRef.current
        let recoveredStaleDrag = false
        if (session.dragActive && e.touches.length === 1) {
          // A new single-finger touchstart means the previous contact is gone,
          // even if the browser omitted touchend and reused its identifier.
          cancelActiveDrag()
          recoveredStaleDrag = true
        } else if (
          session.touchId !== null &&
          !Array.from(e.touches).some(
            (touch) => touch.identifier === session.touchId,
          )
        ) {
          if (session.dragActive) cancelActiveDrag()
          else resetTouchSession()
        }

        if (e.touches.length !== 1) return
        if (isInteractiveReorderTarget(e.target)) return
        if (!recoveredStaleDrag && isSwipeDeleteBlocked()) return

        const touch = e.touches[0]
        clearLongPressTimer()
        detachDocumentTouchTracking()
        touchSessionRef.current = {
          folderId,
          cardEl,
          touchId: touch.identifier,
          startX: touch.clientX,
          startY: touch.clientY,
          touchStartAt: Date.now(),
          lastClientY: touch.clientY,
          longPressTimer: null,
          dragActive: false,
          fromGrip: isReorderGripTarget(e.target),
          offsetY: 0,
          height: 0,
          width: 0,
        }
        setGesturePhase('longPressPending')
        attachDocumentTouchTracking()

        touchSessionRef.current.longPressTimer = setTimeout(() => {
          const s = touchSessionRef.current
          if (s.touchId !== touch.identifier || s.folderId !== folderId) return
          activateDragFromLongPress(folderId, cardEl, s.lastClientY)
        }, MEMO_REORDER_LONG_PRESS_MS)
      }

      const handlers = {
        touchstart: onTouchStart,
      }

      surfaceEl.addEventListener('touchstart', onTouchStart, { passive: true })

      cardBindingsRef.current.set(`${folderId}:${surfaceEl}`, {
        surfaceEl,
        cardEl,
        handlers,
      })
    },
    [
      activateDragFromLongPress,
      attachDocumentTouchTracking,
      clearLongPressTimer,
      cancelActiveDrag,
      detachDocumentTouchTracking,
      disabled,
      isSwipeDeleteBlocked,
      resetTouchSession,
    ],
  )

  const detachCardGesture = useCallback(
    (folderId: string, surfaceEl: HTMLElement) => {
      const key = `${folderId}:${surfaceEl}`
      const binding = cardBindingsRef.current.get(key)
      if (!binding) return
      const { handlers } = binding
      surfaceEl.removeEventListener('touchstart', handlers.touchstart)
      cardBindingsRef.current.delete(key)

      const s = touchSessionRef.current
      if (s.folderId !== folderId) return
      if (s.dragActive) {
        cancelActiveDrag()
        return
      }
      if (s.touchId !== null || s.longPressTimer != null) {
        resetTouchSession()
      }
    },
    [cancelActiveDrag, resetTouchSession],
  )

  useEffect(() => {
    const bindings = cardBindingsRef.current
    const abortAmbientGesture = () => {
      const s = touchSessionRef.current
      if (s.dragActive) {
        cancelActiveDrag()
        return
      }
      if (s.touchId !== null || s.longPressTimer != null) {
        resetTouchSession()
      }
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        abortAmbientGesture()
      }
    }
    const onWindowBlur = () => {
      abortAmbientGesture()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onWindowBlur)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onWindowBlur)
      for (const [, binding] of bindings) {
        const { surfaceEl, handlers } = binding
        surfaceEl.removeEventListener('touchstart', handlers.touchstart)
      }
      bindings.clear()
      clearLongPressTimer()
      detachDocumentTouchTracking()
    }
  }, [
    cancelActiveDrag,
    clearLongPressTimer,
    detachDocumentTouchTracking,
    resetTouchSession,
  ])

  // iPhone では、触れたあとに登録した touchmove でスクロールを止められず、
  // ページが動いて並べ替えが取り消される。触れる前から登録しておく
  useEffect(() => {
    const holdPage = (e: TouchEvent) => {
      if (touchSessionRef.current.dragActive && e.cancelable) e.preventDefault()
    }
    document.addEventListener('touchmove', holdPage, { passive: false })
    return () => document.removeEventListener('touchmove', holdPage)
  }, [])

  const requestStepMove = useCallback(
    (folderId: string, direction: 'up' | 'down' | 'start' | 'end') => {
      if (disabled || dragging) return
      const ids = idsRef.current
      const index = ids.indexOf(folderId)
      if (index < 0) return
      let beforeId: string | null
      switch (direction) {
        case 'up':
          if (index === 0) return
          beforeId = ids[index - 1]
          break
        case 'down':
          if (index >= ids.length - 1) return
          beforeId = index + 2 < ids.length ? ids[index + 2] : null
          break
        case 'start':
          if (index === 0) return
          beforeId = ids[0]
          break
        case 'end':
          if (index === ids.length - 1) return
          beforeId = null
          break
      }
      void onCommit(folderId, beforeId)
    },
    [disabled, dragging, onCommit],
  )

  const announce = useCallback(
    (message: string) => {
      onAnnounce?.(message)
    },
    [onAnnounce],
  )

  const cardGestureApi = useMemo(
    () => ({ attachCardGesture, detachCardGesture }),
    [attachCardGesture, detachCardGesture],
  )

  const shiftOf = useCallback((id: string) => shifts.get(id) ?? 0, [shifts])

  const value = useMemo(
    () => ({
      registerItem,
      shiftOf,
      activeId,
      dragging,
      gesturePhase,
      activePlaceholderHeight,
      requestStepMove,
      announce,
      cancelPendingLongPress,
      isSwipeDeleteBlocked,
      shouldSuppressCardClick,
    }),
    [
      registerItem,
      shiftOf,
      activeId,
      dragging,
      gesturePhase,
      activePlaceholderHeight,
      requestStepMove,
      announce,
      cancelPendingLongPress,
      isSwipeDeleteBlocked,
      shouldSuppressCardClick,
    ],
  )

  return (
    <MobileReorderContext.Provider value={value}>
      <CardGestureContext.Provider value={cardGestureApi}>
        {liftPreview
          ? createPortal(
              <div
                ref={attachLiftContent}
                className="rm-card select-none overflow-hidden shadow-[var(--rm-shadow-popover)] ring-2 ring-[var(--rm-primary-border)]"
                style={{
                  position: 'fixed',
                  left: liftPreview.left,
                  top: liftPreview.top,
                  width: liftPreview.width,
                  height: liftPreview.height,
                  zIndex: 70,
                  pointerEvents: 'none',
                  margin: 0,
                }}
                aria-hidden
              />,
              document.body,
            )
          : null}
        <div
          style={
            trailingSpace > 0 ? { paddingBottom: trailingSpace } : undefined
          }
        >
          {children}
        </div>
      </CardGestureContext.Provider>
    </MobileReorderContext.Provider>
  )
}

export function MemoMobileReorderLiveRegion({ message }: { message: string }) {
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  )
}

type GestureRootProps = {
  folderId: string
  cardRootRef: RefObject<HTMLElement | null>
  children: ReactNode
}

export function MemoMobileReorderGestureRoot({
  folderId,
  cardRootRef,
  children,
}: GestureRootProps) {
  const reorder = useContext(MobileReorderContext)
  const cardGesture = useContext(CardGestureContext)
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const blockSelection =
    reorder?.dragging ||
    reorder?.gesturePhase === 'longPressPending' ||
    reorder?.gesturePhase === 'dragging'

  useEffect(() => {
    if (!cardGesture) return
    const surface = surfaceRef.current
    const card = cardRootRef.current
    if (!surface || !card) return
    cardGesture.attachCardGesture(folderId, surface, card)
    return () => cardGesture.detachCardGesture(folderId, surface)
  }, [cardGesture, cardRootRef, folderId])

  return (
    <div
      ref={surfaceRef}
      data-memo-gesture-surface
      className={`min-w-0 flex-1 ${blockSelection ? 'select-none' : ''}`}
      onContextMenu={(e) => {
        if (!blockSelection) return
        e.preventDefault()
      }}
      onClickCapture={(e) => {
        if (reorder?.shouldSuppressCardClick()) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
    >
      {children}
    </div>
  )
}

type A11yProps = {
  folderId: string
  folderName: string
  index: number
  total: number
  disabled?: boolean
}

export function MemoMobileReorderA11yControls({
  folderId,
  folderName,
  index,
  total,
  disabled = false,
}: A11yProps) {
  const { requestStepMove, dragging } = useMobileReorder()

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || dragging) return
    let direction: 'up' | 'down' | 'start' | 'end' | null = null
    if (e.key === 'ArrowUp' && e.shiftKey) direction = 'start'
    else if (e.key === 'ArrowUp') direction = 'up'
    else if (e.key === 'ArrowDown' && e.shiftKey) direction = 'end'
    else if (e.key === 'ArrowDown') direction = 'down'
    if (!direction) return
    if (direction === 'up' && index === 0) return
    if (direction === 'down' && index >= total - 1) return
    if (direction === 'start' && index === 0) return
    if (direction === 'end' && index >= total - 1) return
    e.preventDefault()
    e.stopPropagation()
    requestStepMove(folderId, direction)
  }

  return (
    <button
      type="button"
      data-memo-reorder-a11y
      disabled={disabled || dragging}
      aria-label={`${folderName}の並べ替え`}
      aria-describedby={`memo-reorder-hint-${folderId}`}
      onKeyDown={onKeyDown}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="memo-reorder-a11y-btn"
    >
      <span id={`memo-reorder-hint-${folderId}`}>
        {`位置 ${index + 1} / ${total}。上下キーで1段、Shift+上下で先頭・末尾。カード余白の長押しでドラッグ。`}
      </span>
    </button>
  )
}

export function MemoMobileReorderItemRegistrar({
  folderId,
  rootRef,
}: {
  folderId: string
  rootRef: HTMLElement | null
}) {
  const { registerItem } = useMobileReorder()
  useEffect(() => {
    registerItem(folderId, rootRef)
    return () => registerItem(folderId, null)
  }, [folderId, rootRef, registerItem])
  return null
}
