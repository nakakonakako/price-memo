import { lazy, Suspense, useMemo, type ReactNode } from 'react'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import type { PriceRecord } from '@/features/records/types'
import {
  formatShortRecordedAt,
  formatYen,
} from '@/features/records/utils/unitPrice'
import { diffVs, formatDiffInWords, type FolderStats } from '../utils/stats'

const FolderTrendPanel = lazy(() =>
  import('@/features/trends/components/FolderTrendPanel').then((m) => ({
    default: m.FolderTrendPanel,
  })),
)

const cardClass = 'rm-card min-w-0 rounded-[var(--rm-radius-panel)] p-4 xl:p-5'

/**
 * これまでの平均・最安・直近。見つけた値段が入ると、同じ行に差を出す。
 * 入力の前後で行の位置は変わらない
 */
export function PastPrices({
  stats,
  valueLabel,
  trialValue,
  emptyText,
  unitToggle,
  storeFilter,
}: {
  stats: FolderStats | null
  valueLabel: string
  trialValue: number | null
  emptyText: string
  unitToggle: ReactNode
  storeFilter: ReactNode
}) {
  const rows = stats
    ? [
        { label: '平均', value: stats.avg, source: `${stats.count}件` },
        {
          label: '最安',
          value: stats.min,
          source: `${stats.minStore} ${formatShortRecordedAt(stats.minDate)}`,
        },
        {
          label: '直近',
          value: stats.latest,
          source: `${stats.latestStore} ${formatShortRecordedAt(stats.latestDate)}`,
        },
      ]
    : []

  return (
    <section aria-label="これまでの単価" className={`${cardClass} space-y-3`}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">
          これまでの単価
          <span className="ml-2 text-sm font-normal text-[var(--rm-text-muted)]">
            {valueLabel}
          </span>
        </h3>
        {unitToggle}
      </div>
      {storeFilter}
      <div className="flex min-h-12 items-center justify-between gap-3 rounded-md bg-[var(--rm-primary-subtle)] px-3 py-2">
        {trialValue == null ? (
          <p className="text-sm text-[var(--rm-text-secondary)] [word-break:auto-phrase]">
            値段と内容量を入れると比べられます
          </p>
        ) : (
          <>
            <p className="font-bold text-[var(--rm-primary)]">今回の単価</p>
            <p className="rm-amount text-xl font-bold text-[var(--rm-primary)]">
              {formatYen(trialValue, 1)}
            </p>
          </>
        )}
      </div>
      {stats ? (
        <dl className="divide-y divide-[var(--rm-border-subtle)]">
          {rows.map(({ label, value, source }) => {
            const diff = trialValue == null ? null : diffVs(trialValue, value)
            return (
              <div
                key={label}
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(4.5rem,auto)] items-center gap-2 px-3 py-2"
              >
                <dt className="min-w-0">
                  {label}
                  <span className="block truncate text-xs text-[var(--rm-text-muted)]">
                    {source}
                  </span>
                </dt>
                <dd className="text-right text-sm font-bold">
                  {diff != null && (
                    <span className={diffToneClass(diff)}>
                      {formatDiffInWords(diff)}
                    </span>
                  )}
                </dd>
                <dd className="rm-amount text-right text-lg font-bold">
                  {formatYen(value, 1)}
                </dd>
              </div>
            )
          })}
        </dl>
      ) : (
        <p className="px-3 text-sm text-[var(--rm-text-muted)]">{emptyText}</p>
      )}
    </section>
  )
}

function diffToneClass(diff: number) {
  const words = formatDiffInWords(diff)
  if (words.endsWith('安い')) return 'text-[var(--rm-success)]'
  if (words.endsWith('高い')) return 'text-[var(--rm-warning)]'
  return 'text-[var(--rm-text-muted)]'
}

/** 店頭で見るのは最近の動きだけでよい。長い推移と全件の記録はフォルダで見る */
const MEMO_CHART_LIMIT = 10

export function MemoTrend({
  folderId,
  records,
}: {
  folderId: string
  records: PriceRecord[]
}) {
  const recent = useMemo(
    () =>
      [...records]
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
        .slice(0, MEMO_CHART_LIMIT),
    [records],
  )
  // 1件だけでは推移にならない
  if (records.length < 2) return null
  return (
    <div className="h-64 min-w-0">
      <Suspense
        fallback={
          <div className={`${cardClass} h-full`}>
            <LoadingMessage />
          </div>
        }
      >
        <FolderTrendPanel
          folderId={folderId}
          records={recent}
          note={
            records.length > recent.length
              ? `直近${recent.length}件`
              : undefined
          }
          layout="memo"
        />
      </Suspense>
    </div>
  )
}
