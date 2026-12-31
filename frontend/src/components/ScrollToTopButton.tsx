import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useTrashDragOptional } from '@/components/trash/TrashDragContext'

type Props = {
  /** Show after scrolling past this many pixels. */
  threshold?: number
  /** 右下に別の丸いボタンがある画面では、その左に並べる */
  beside?: boolean
}

export function ScrollToTopButton({ threshold = 400, beside = false }: Props) {
  const [visible, setVisible] = useState(false)
  const trash = useTrashDragOptional()
  const dragging = trash?.dragging ?? false

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > threshold)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [threshold])

  if (!visible || dragging) return null

  return (
    <button
      type="button"
      aria-label="一番上に戻る"
      onClick={() => {
        const reducesMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)',
        ).matches
        window.scrollTo({ top: 0, behavior: reducesMotion ? 'auto' : 'smooth' })
      }}
      className={`rm-pop fixed z-30 ${
        beside
          ? 'right-20 bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
          : 'right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))]'
      } flex h-12 w-12 items-center justify-center rounded-full border border-[var(--rm-border)] bg-[var(--rm-surface)] text-[var(--rm-primary)] shadow-[var(--rm-shadow-popover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)] lg:bottom-6 lg:right-6`}
    >
      <ArrowUp aria-hidden="true" className="h-5 w-5" />
    </button>
  )
}
