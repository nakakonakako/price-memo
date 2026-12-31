import { Copy, Pencil, Trash2 } from 'lucide-react'
import { SwipeToDeleteRow } from '@/components/catalog/SwipeToDeleteRow'
import { IconButton } from '@/components/ui/IconButton'
import type { PriceRecord } from '@/features/records/types'
import {
  formatShortRecordedAt,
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
  /** 確認は呼び出し側で出す */
  onDelete: () => void
  /** スマホでは、ごみ箱ボタンの代わりに左スワイプで削除する */
  swipeToDelete: boolean
  /** 全部の記録で同じなら見出しに一度だけ出し、行では省く */
  hidePriceUnit?: boolean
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
  swipeToDelete,
  hidePriceUnit = false,
  focused = false,
  onHover,
}: Props) {
  const price = unitPriceText(record)
  const paidText = `${formatYen(record.price, 0)} / ${record.amount}${unitLabel(record.unit)}`
  const row = (
    <div
      className={`flex min-w-0 items-center gap-1 py-2 transition-colors lg:rounded-md lg:pl-2 ${
        focused
          ? 'bg-[var(--rm-surface-subtle)] shadow-[inset_0_0_0_1px_var(--rm-primary-border)]'
          : 'bg-[var(--rm-surface)]'
      }`}
    >
      {swipeToDelete ? (
        // スマホは、比べる単価だけを右に大きく出し、残りは小さく1行にまとめる
        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-bold">{peerLabel}</p>
            <p className="rm-amount flex flex-wrap gap-x-2 text-xs text-[var(--rm-text-muted)]">
              <time dateTime={record.recorded_at}>
                {formatShortRecordedAt(record.recorded_at)}
              </time>
              <span>{paidText}</span>
            </p>
            {record.note?.trim() && (
              <p className="text-xs text-[var(--rm-text-muted)] [overflow-wrap:anywhere]">
                {record.note}
              </p>
            )}
          </div>
          {price && (
            <p className="rm-amount shrink-0 text-right text-lg leading-6 font-bold">
              {price.value}
              {!hidePriceUnit && (
                <span className="block text-xs font-normal text-[var(--rm-text-muted)]">
                  / {price.per}
                </span>
              )}
            </p>
          )}
        </div>
      ) : (
        // 狭いときは左右2段、広いときは1行に並べて真ん中を空けない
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
          {/* 収まらないときは、重ねずに値段を次の行へ送る */}
          <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 @xl:contents">
            <p className="rm-amount text-sm text-[var(--rm-text-muted)] @xl:col-start-1 @xl:row-start-1">
              <span className="@xs:hidden">
                {formatShortRecordedAt(record.recorded_at)}
              </span>
              <span className="hidden @xs:inline">{record.recorded_at}</span>
            </p>
            <p className="rm-amount ml-auto text-right text-sm text-[var(--rm-text-secondary)] @xl:col-start-3 @xl:row-start-1">
              {paidText}
            </p>
          </div>
          {record.note?.trim() && (
            <p className="col-span-2 text-sm text-[var(--rm-text-secondary)] [overflow-wrap:anywhere] @xl:col-span-3 @xl:col-start-2">
              {record.note}
            </p>
          )}
        </div>
      )}
      <div className="flex shrink-0 items-center">
        <IconButton Icon={Copy} label="複製" onClick={onCopy} />
        <IconButton Icon={Pencil} label="編集" onClick={onEdit} />
        {!swipeToDelete && (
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
      {swipeToDelete ? (
        <SwipeToDeleteRow onDelete={onDelete}>{row}</SwipeToDeleteRow>
      ) : (
        row
      )}
    </li>
  )
}
