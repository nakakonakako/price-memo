/** Hold still this long on a card body to start reorder drag. */
export const MEMO_REORDER_LONG_PRESS_MS = 350
/** Movement before long-press completes cancels the hold (scroll / swipe win). */
export const MEMO_REORDER_LONG_PRESS_MOVE_CANCEL_PX = 10

export function shouldCancelLongPress(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > MEMO_REORDER_LONG_PRESS_MOVE_CANCEL_PX
}

/** つまみ（⠿）を上下に動かしたとみなす距離。横の動きは左スワイプの削除に譲る */
const GRIP_DRAG_START_PX = 4

export function startsGripDrag(dx: number, dy: number): boolean {
  return Math.abs(dy) >= GRIP_DRAG_START_PX && Math.abs(dy) > Math.abs(dx)
}

export function isReorderGripTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('[data-memo-grip]')
}

export function isInteractiveReorderTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest(
      'button, input, select, textarea, a, label, form, [data-no-trash-drag], [data-memo-reorder-a11y]',
    )
  )
}

/** 端から、この距離に入ったらスクロールを始める（上のヘッダーと下のタブバーを除く） */
const EDGE_ZONE_PX = 64
const HEADER_PX = 48
const TAB_BAR_PX = 56
const MAX_EDGE_SPEED_PX = 14

/**
 * ドラッグ中、画面の端で1コマに動かす量（px）。上は負、下は正。
 * 端の近くでつまんだだけでは動かさず、そちらへ動かしたときに始める
 */
export function edgeScrollSpeed(
  y: number,
  startY: number,
  viewportHeight: number,
): number {
  const above = HEADER_PX + EDGE_ZONE_PX - y
  const below = y - (viewportHeight - TAB_BAR_PX - EDGE_ZONE_PX)
  const speed = (depth: number) =>
    Math.min(MAX_EDGE_SPEED_PX, Math.ceil(depth / 5))
  if (above > 0 && y < startY - MEMO_REORDER_LONG_PRESS_MOVE_CANCEL_PX) {
    return -speed(above)
  }
  if (below > 0 && y > startY + MEMO_REORDER_LONG_PRESS_MOVE_CANCEL_PX) {
    return speed(below)
  }
  return 0
}
