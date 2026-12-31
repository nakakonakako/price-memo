import { useEffect, useRef } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { addBackLayer } from '@/lib/backLayers'

/**
 * スマホで開いている間、ブラウザや端末の「戻る」で閉じる。
 * behind … ダイアログの後ろにある画面。先に手前のダイアログから閉じる
 */
export function useBackToClose(
  open: boolean,
  onClose: () => void,
  { behind = false }: { behind?: boolean } = {},
) {
  const isLargeScreen = useMediaQuery('(min-width: 1024px)')
  const enabled = open && !isLargeScreen
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    if (!enabled) return
    return addBackLayer({ close: () => onCloseRef.current() }, behind)
  }, [enabled, behind])
}
