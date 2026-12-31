import { useState, type KeyboardEvent } from 'react'

export const candidateOptionId = (listId: string, index: number) =>
  `${listId}-${index}`

/** 候補付きの入力欄の、矢印・Enter・Esc の操作と読み上げ用の属性 */
export function useCandidateKeys({
  listId,
  count,
  open,
  setOpen,
  onPick,
}: {
  listId: string
  count: number
  open: boolean
  setOpen: (open: boolean) => void
  onPick: (index: number) => void
}) {
  const [index, setIndex] = useState(-1)
  const activeIndex = open && index < count ? index : -1

  /** 候補を動かした・閉じたときは true。欄の側の処理は不要 */
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>): boolean => {
    // 変換中の Enter や矢印は、文字の変換に使う
    if (e.nativeEvent.isComposing) return true
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      else if (count > 0) {
        const step = e.key === 'ArrowDown' ? 1 : -1
        const from = activeIndex < 0 && step < 0 ? 0 : activeIndex
        setIndex((from + step + count) % count)
      }
      return true
    }
    if (e.key === 'Escape' && open) {
      // 候補だけを閉じ、開いているダイアログは残す
      e.stopPropagation()
      setOpen(false)
      return true
    }
    if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault()
      onPick(activeIndex)
      return true
    }
    return false
  }

  const expanded = open && count > 0
  return {
    activeIndex,
    resetActive: () => setIndex(-1),
    handleKeyDown,
    comboboxProps: {
      role: 'combobox' as const,
      'aria-autocomplete': 'list' as const,
      'aria-expanded': expanded,
      'aria-controls': expanded ? listId : undefined,
      'aria-activedescendant':
        activeIndex >= 0 ? candidateOptionId(listId, activeIndex) : undefined,
    },
  }
}
