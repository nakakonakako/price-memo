import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

type Props = {
  /** 選択中の行。行の側は data-selected を付ける */
  selectedId: string | null
  /** 並べ替えのドラッグ中など、滑る面を隠すとき */
  hideHighlight?: boolean
  className?: string
  children: ReactNode
}

/** 選択中の色の面が、選んだ行まで滑って動く一覧（サイドバーのメニューと同じ動き） */
export function SelectableList({
  selectedId,
  hideHighlight = false,
  className = '',
  children,
}: Props) {
  const listRef = useRef<HTMLUListElement>(null)
  const highlightRef = useRef<HTMLSpanElement>(null)
  const shownIdRef = useRef<string | null>(null)

  // 行の位置は並び順や幅で変わるので、描画のたびに合わせる
  useLayoutEffect(() => {
    placeHighlight(
      listRef.current,
      highlightRef.current,
      // 選ぶ行が変わったときだけ滑らせ、並び順が変わっただけなら動きを付けない
      shownIdRef.current !== null && shownIdRef.current !== selectedId,
    )
    shownIdRef.current = selectedId
  })

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() =>
      placeHighlight(list, highlightRef.current, null),
    )
    observer.observe(list)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="relative">
      <span
        ref={highlightRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 rounded-lg bg-[var(--rm-primary-subtle)] ease-out ${
          hideHighlight ? 'invisible' : ''
        }`}
      />
      <ul ref={listRef} className={`relative ${className}`}>
        {children}
      </ul>
    </div>
  )
}

/** animate が null なら、今の動きの有無を変えない */
function placeHighlight(
  list: HTMLElement | null,
  highlight: HTMLElement | null,
  animate: boolean | null,
) {
  if (!list || !highlight) return
  const row = list.querySelector<HTMLElement>('[data-selected="true"]')
  if (!row) {
    highlight.style.opacity = '0'
    return
  }
  const transform = `translateY(${row.offsetTop}px)`
  const height = `${row.offsetHeight}px`
  if (
    highlight.style.opacity === '1' &&
    highlight.style.transform === transform &&
    highlight.style.height === height
  ) {
    return
  }
  if (animate !== null) {
    highlight.style.transition = animate
      ? 'transform 200ms ease-out, height 200ms ease-out'
      : 'none'
  }
  highlight.style.opacity = '1'
  highlight.style.transform = transform
  highlight.style.height = height
}
