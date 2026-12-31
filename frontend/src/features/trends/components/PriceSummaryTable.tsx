import { formatYen } from '@/features/records/utils/unitPrice'

export type PriceSummaryRow = {
  key: string
  name: string
  /** 行によって単価の基準が違うときに、名前の横へ添える */
  unitText?: string
  count: number
  avg: number
  min: number
}

type Props = {
  title: string
  /** 見出しに添える単価の基準。行ごとに違うときは unitText を使う */
  note?: string
  nameLabel: string
  /** 行を選ぶと何が起きるか。選ぶ意味がある2行以上のときだけ出す */
  hint: string
  rows: PriceSummaryRow[]
  selectedKey: string | null
  onSelect: (key: string | null) => void
  className?: string
}

/** 店別・品目別の件数と平均と最安。行を選ぶと、隣の表示を絞り込む */
export function PriceSummaryTable({
  title,
  note,
  nameLabel,
  hint,
  rows,
  selectedKey,
  onSelect,
  className = '',
}: Props) {
  const toggle = (key: string) => onSelect(selectedKey === key ? null : key)

  return (
    <section
      aria-label={title}
      className={`rm-card min-w-0 rounded-[var(--rm-radius-panel)] p-3 sm:p-4 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-bold">
          {title}
          {note && (
            <span className="ml-2 text-xs font-normal text-[var(--rm-text-muted)]">
              {note}
            </span>
          )}
        </h3>
        {rows.length > 1 && (
          <p className="text-xs text-[var(--rm-text-muted)]">{hint}</p>
        )}
      </div>
      <table className="-mx-2 mt-2 w-[calc(100%+1rem)] table-fixed text-sm">
        <thead className="text-xs text-[var(--rm-text-muted)]">
          <tr>
            <th className="px-2 py-1.5 text-left font-normal">{nameLabel}</th>
            <th className="w-12 px-1 py-1.5 text-right font-normal">件数</th>
            <th className="w-20 px-1 py-1.5 text-right font-normal">平均</th>
            <th className="w-20 px-2 py-1.5 text-right font-normal">最安</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--rm-border-subtle)] border-t border-[var(--rm-border-subtle)]">
          {rows.map((row) => {
            const active = selectedKey === row.key
            return (
              <tr
                key={row.key}
                onClick={() => toggle(row.key)}
                className={`cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--rm-primary-subtle)]'
                    : 'hover:bg-[var(--rm-surface-subtle)]'
                }`}
              >
                <td className="p-0">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={(event) => {
                      event.stopPropagation()
                      toggle(row.key)
                    }}
                    className={`flex min-h-11 w-full items-baseline gap-2 px-2 py-2 text-left font-bold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rm-focus)] lg:min-h-9 ${
                      active ? 'text-[var(--rm-primary)]' : ''
                    }`}
                  >
                    <span className="min-w-0 truncate">{row.name}</span>
                    {row.unitText && (
                      <span className="shrink-0 text-xs font-normal text-[var(--rm-text-muted)]">
                        {row.unitText}
                      </span>
                    )}
                  </button>
                </td>
                <td className="rm-amount px-1 text-right">{row.count}</td>
                <td className="rm-amount px-1 text-right font-bold">
                  {formatYen(row.avg, 1)}
                </td>
                <td className="rm-amount px-2 text-right">
                  {formatYen(row.min, 1)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
