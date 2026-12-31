import type { KeyboardEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { SwipeToDeleteRow } from '@/components/catalog/SwipeToDeleteRow'

type Props = {
  id: string
  name: string
  /** 記録の件数。まだ分からないときは null にして何も出さない */
  count: number | null
  selected: boolean
  onOpen: (id: string) => void | Promise<void>
  /** スマホの左スワイプ。確認は呼び出し側で出す */
  onSwipeDelete?: () => void
}

/** フォルダと店の一覧の1行。行のどこを押しても記録を開く */
export function CatalogListRow({
  id,
  name,
  count,
  selected,
  onOpen,
  onSwipeDelete,
}: Props) {
  const open = () => void onOpen(id)

  const openByKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  }

  // button 要素の上ではスワイプを始められないため、role で押せる行にする
  const row = (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? 'true' : undefined}
      aria-label={
        count == null ? `${name}の記録` : `${name}の記録（${count}件）`
      }
      onClick={open}
      onKeyDown={openByKey}
      // 選択中の色は一覧の側（SelectableList）で滑らせる
      className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rm-focus)] lg:min-h-11 ${
        selected
          ? 'text-[var(--rm-primary)]'
          : 'max-lg:bg-[var(--rm-surface-subtle)] lg:hover:bg-[var(--rm-surface-muted)]'
      }`}
    >
      <span className="min-w-0 flex-1 truncate font-bold">{name}</span>
      {count != null && (
        <span className="rm-amount text-sm text-[var(--rm-text-muted)]">
          {count}件
        </span>
      )}
      <ChevronRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-[var(--rm-text-muted)] lg:hidden"
      />
    </div>
  )

  return (
    <li className="min-w-0" data-selected={selected}>
      {onSwipeDelete ? (
        <SwipeToDeleteRow
          onDelete={onSwipeDelete}
          className="overflow-hidden rounded-lg"
        >
          {row}
        </SwipeToDeleteRow>
      ) : (
        row
      )}
    </li>
  )
}
