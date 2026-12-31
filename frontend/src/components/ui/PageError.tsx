import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { ErrorMessage } from './ErrorMessage'

/** 一覧の上に出すエラー。下の方で操作していて見えないときは、通知でも知らせる */
export function PageError({ children: message }: { children: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    // 別のタブを開いていて表示されていないときは知らせない
    if (!el || el.getClientRects().length === 0) return
    const { top, bottom } = el.getBoundingClientRect()
    if (bottom > 0 && top < window.innerHeight) return
    toast.error(message, { id: 'page-error' })
  }, [message])

  return (
    <div ref={ref}>
      <ErrorMessage>{message}</ErrorMessage>
    </div>
  )
}
