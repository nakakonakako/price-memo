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
}: Props) {
  const price = unitPriceText(record)
  const row = (
    <div className="flex min-w-0 items-center gap-1 bg-[var(--rm-surface)] py-2">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{peerLabel}</p>
          <p className="rm-amount text-sm text-[var(--rm-text-muted)]">
            {record.recorded_at}
          </p>
          {record.note?.trim() && (
            <p className="text-sm text-[var(--rm-text-secondary)] [overflow-wrap:anywhere]">
              {record.note}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          {price && (
            <p className="rm-amount font-bold">
              {price.value}
              <span className="text-xs font-normal text-[var(--rm-text-muted)]">
                {' '}
                / {price.per}
              </span>
            </p>
          )}
          <p className="rm-amount text-sm text-[var(--rm-text-secondary)]">
            {formatYen(record.price, 0)} / {record.amount}
            {unitLabel(record.unit)}
          </p>
        </div>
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
    <li className="min-w-0">
      {onSwipeDelete ? (
        <SwipeToDeleteRow onDelete={onSwipeDelete}>{row}</SwipeToDeleteRow>
      ) : (
        row
      )}
    </li>
  )
}
