import { Copy, Pencil, Trash2 } from 'lucide-react'
import { SwipeToDeleteRow } from '@/components/catalog/SwipeToDeleteRow'
import { IconButton } from '@/components/ui/IconButton'
import type { PriceRecord } from '@/features/records/types'
import {
  formatYen,
  perHundredPrice,
  unitLabel,
  unitPrice,
} from '@/features/records/utils/unitPrice'

type Props = {
  record: PriceRecord
  /** フォルダの詳細では店名、店の詳細では品目名 */
  peerLabel: string
  onCopy: () => void
  onEdit: () => void
  /** PCのごみ箱ボタン。確認は呼び出し側で出す */
  onDelete?: () => void
  /** スマホの左スワイプ。その場で削除する */
  onSwipeDelete?: () => void
  /** グラフで選ばれている記録。枠を付けて示す */
  focused?: boolean
  /** マウスを重ねたとき。グラフの点と合わせるために使う */
  onHover?: () => void
}

function unitPriceText(record: PriceRecord) {
  const perHundred = perHundredPrice(record.price, record.amount, record.unit)
  if (perHundred != null) {
    return {
      value: formatYen(perHundred, 1),
      per: `100${unitLabel(record.unit)}`,
    }
  }
  const per = unitPrice(record.price, record.amount)
  return per == null
    ? null
    : { value: formatYen(per, 2), per: unitLabel(record.unit) }
}

export function CatalogRecordRow({
  record,
  peerLabel,
  onCopy,
  onEdit,
  onDelete,
  onSwipeDelete,
  focused = false,
  onHover,
}: Props) {
  const price = unitPriceText(record)
  const row = (
    <div
      className={`flex min-w-0 items-center gap-1 py-2 transition-colors lg:rounded-md lg:pl-2 ${
        focused
          ? 'bg-[var(--rm-surface-subtle)] shadow-[inset_0_0_0_1px_var(--rm-primary-border)]'
          : 'bg-[var(--rm-surface)]'
      }`}
    >
      {/* 狭いときは左右2段、広いときは1行に並べて真ん中を空けない */}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 @xl:grid-cols-[6.5rem_minmax(0,1fr)_8rem_7.5rem]">
        <p className="truncate font-bold @xl:col-start-2 @xl:row-start-1">
          {peerLabel}
        </p>
        <p className="rm-amount text-right font-bold @xl:col-start-4 @xl:row-start-1">
          {price && (
            <>
              {price.value}
              <span className="text-xs font-normal text-[var(--rm-text-muted)]">
                {' '}
                / {price.per}
              </span>
            </>
          )}
        </p>
        <p className="rm-amount text-sm text-[var(--rm-text-muted)] @xl:col-start-1 @xl:row-start-1">
          {record.recorded_at}
        </p>
        <p className="rm-amount text-right text-sm text-[var(--rm-text-secondary)] @xl:col-start-3 @xl:row-start-1">
          {formatYen(record.price, 0)} / {record.amount}
          {unitLabel(record.unit)}
        </p>
        {record.note?.trim() && (
          <p className="col-span-2 text-sm text-[var(--rm-text-secondary)] [overflow-wrap:anywhere] @xl:col-span-3 @xl:col-start-2">
            {record.note}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <IconButton Icon={Copy} label="複製" onClick={onCopy} />
        <IconButton Icon={Pencil} label="編集" onClick={onEdit} />
        {onDelete && (
          <IconButton
            Icon={Trash2}
            label="記録を削除"
            tone="danger"
            onClick={onDelete}
          />
        )}
      </div>
    </div>
  )

  return (
    <li
      className="min-w-0 @container"
      data-record-id={record.id}
      data-focused={focused}
      onMouseEnter={onHover}
    >
      {onSwipeDelete ? (
        <SwipeToDeleteRow onDelete={onSwipeDelete}>{row}</SwipeToDeleteRow>
      ) : (
        row
      )}
    </li>
  )
}
