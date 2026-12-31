import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { useResumeCatalogRefresh } from '@/hooks/useResumeCatalogRefresh'
import { useExternalCatalogRefresh } from '@/hooks/useExternalCatalogRefresh'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { listRecords } from '@/features/records/api/recordsApi'
import type { PriceRecord, PriceUnit } from '@/features/records/types'
import { toUserMessage } from '@/lib/userError'
import {
  formatYen,
  supportsPerHundred,
  unitLabel,
} from '@/features/records/utils/unitPrice'
import {
  dominantUnit,
  summarizeByStore,
  toChronologicalChartData,
  toTrendPoints,
  type PriceBasis,
  type StoreSummary,
  type TrendPoint,
} from '../utils/aggregate'

type Props = {
  folderId: string
  folderName?: string
  /** When set, chart follows parent data (e.g. folder tab) without refetching. */
  records?: PriceRecord[]
  recordsLoading?: boolean
  compact?: boolean
  /** Trends tab keep-alive: refetch records on app resume without remounting. */
  resumeSyncActive?: boolean
}

export function FolderTrendPanel({
  folderId,
  records: recordsProp,
  recordsLoading: recordsLoadingProp,
  compact = false,
  resumeSyncActive = false,
}: Props) {
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const [fetchedRecords, setFetchedRecords] = useState<PriceRecord[]>([])
  const [fetchLoading, setFetchLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [unit, setUnit] = useState<PriceUnit>('g')
  const [basis, setBasis] = useState<PriceBasis>('per_100')
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)
  const [selectedStore, setSelectedStore] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const initializedFolderRef = useRef<string | null>(null)
  const hadRecordsRef = useRef(false)
  const chartWrapRef = useRef<HTMLDivElement>(null)

  const CHART_PAD = 8
  const Y_AXIS_WIDTH = 44
  const CHART_MARGIN_RIGHT = 8
  /** Reserves one line so chart position stays stable when toggling store filter. */
  const storeFilterSlotClass =
    'flex w-full min-h-[1.75rem] items-center text-sm text-[var(--rm-text-secondary)]'
  /** Reserves space for PointDetail including a wrapped store name (2 lines). */
  const detailSlotClass = 'min-h-[6rem] lg:min-h-[2.75rem]'

  const usesExternalRecords = recordsProp !== undefined
  const fetchGenerationRef = useRef(0)

  const fetchRecordsFromServer = useCallback(async () => {
    if (usesExternalRecords) return
    const generation = ++fetchGenerationRef.current
    const userIdAtStart = getCurrentAuthUserId()
    if (!userIdAtStart) return
    setFetchLoading(true)
    setFetchError(null)
    try {
      const list = await listRecords(folderId)
      if (
        generation !== fetchGenerationRef.current ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      setFetchedRecords(list)
    } catch (err) {
      if (
        generation !== fetchGenerationRef.current ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      setFetchError(toUserMessage(err, '記録の取得に失敗しました。'))
    } finally {
      if (generation === fetchGenerationRef.current) {
        setFetchLoading(false)
      }
    }
  }, [folderId, usesExternalRecords])

  const invalidateResumeFetch = useCallback(() => {
    fetchGenerationRef.current += 1
  }, [])

  useEffect(() => {
    if (usesExternalRecords) return
    const frame = requestAnimationFrame(() => {
      void fetchRecordsFromServer()
    })
    return () => {
      cancelAnimationFrame(frame)
      fetchGenerationRef.current += 1
    }
  }, [fetchRecordsFromServer, usesExternalRecords])

  useResumeCatalogRefresh({
    active: resumeSyncActive && !usesExternalRecords,
    onResumeSignal: invalidateResumeFetch,
    onRefresh: fetchRecordsFromServer,
  })

  useExternalCatalogRefresh({
    active: resumeSyncActive && !usesExternalRecords,
    tables: ['price_records'],
    onSignal: invalidateResumeFetch,
    onRefresh: fetchRecordsFromServer,
  })

  const records = recordsProp ?? fetchedRecords
  const recordsLoading = recordsLoadingProp ?? fetchLoading
  const error = fetchError

  useEffect(() => {
    if (initializedFolderRef.current !== folderId) {
      initializedFolderRef.current = folderId
      hadRecordsRef.current = false
    }
    if (records.length === 0) return
    if (!hadRecordsRef.current) {
      const dom = dominantUnit(records)
      if (dom) {
        const frame = requestAnimationFrame(() => {
          setUnit(dom)
          setBasis(supportsPerHundred(dom) ? 'per_100' : 'per_unit')
        })
        hadRecordsRef.current = true
        return () => cancelAnimationFrame(frame)
      }
      hadRecordsRef.current = true
    }
  }, [folderId, records])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setSelectedRecordId(null)
      setSelectedStore(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [folderId, unit, basis])

  const unitsInFolder = useMemo(() => {
    return [...new Set(records.map((r) => r.unit.trim()).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'ja'),
    )
  }, [records])

  const effectiveBasis: PriceBasis = supportsPerHundred(unit)
    ? basis
    : 'per_unit'

  const allPoints = useMemo(
    () => toTrendPoints(records, unit, effectiveBasis),
    [records, unit, effectiveBasis],
  )

  const storeSummaries = useMemo(() => summarizeByStore(allPoints), [allPoints])

  const activeStoreFilter = useMemo(() => {
    if (!selectedStore) return null
    return storeSummaries.some((s) => s.store === selectedStore)
      ? selectedStore
      : null
  }, [selectedStore, storeSummaries])

  const points = useMemo(() => {
    if (!activeStoreFilter) return allPoints
    return allPoints.filter((p) => p.store === activeStoreFilter)
  }, [allPoints, activeStoreFilter])

  const selectedIndex = selectedRecordId
    ? points.findIndex((point) => point.id === selectedRecordId)
    : null
  const selectedPoint =
    selectedRecordId == null
      ? null
      : (points.find((point) => point.id === selectedRecordId) ?? null)

  const chartRows = useMemo(
    () => toChronologicalChartData(points),
    [points],
  )

  const valueLabel =
    effectiveBasis === 'per_100'
      ? `円/100${unitLabel(unit)}`
      : `円/${unitLabel(unit)}`

  const fieldClass =
    'w-full rm-field px-2.5 py-2 text-sm lg:w-auto lg:min-w-20 lg:py-1'

  const skipped = records.filter((r) => r.unit !== unit).length
  const chartHeight = compact ? 220 : 320

  const handleChartMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isMobile || points.length === 0) return
    const el = chartWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const plotLeft = CHART_PAD + Y_AXIS_WIDTH
    const plotRight = CHART_MARGIN_RIGHT + CHART_PAD
    const x = e.clientX - rect.left - plotLeft
    const plotWidth = rect.width - plotLeft - plotRight
    if (plotWidth <= 0) return
    const ratio = Math.max(0, Math.min(1, x / plotWidth))
    const idx =
      points.length === 1 ? 0 : Math.round(ratio * (points.length - 1))
    setSelectedRecordId(points[idx]?.id ?? null)
  }

  const filterControls = (
    <>
      <label className="block space-y-1 lg:flex lg:items-center lg:gap-2 lg:space-y-0">
        <span className="shrink-0 text-sm text-[var(--rm-text-secondary)]">単位</span>
        <select
          className={fieldClass}
          value={unit}
          onChange={(e) => {
            const next = e.target.value as PriceUnit
            setUnit(next)
            if (!supportsPerHundred(next)) setBasis('per_unit')
          }}
          disabled={unitsInFolder.length === 0}
        >
          {(unitsInFolder.length > 0 ? unitsInFolder : ['g']).map((u) => (
            <option key={u} value={u}>
              {unitLabel(u)}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 lg:flex lg:items-center lg:gap-2 lg:space-y-0">
        <span className="shrink-0 text-sm text-[var(--rm-text-secondary)]">表示</span>
        <select
          className={fieldClass}
          value={effectiveBasis}
          onChange={(e) => setBasis(e.target.value as PriceBasis)}
          disabled={!supportsPerHundred(unit)}
        >
          <option value="per_unit">1{unitLabel(unit)}あたり</option>
          {supportsPerHundred(unit) && (
            <option value="per_100">100{unitLabel(unit)}あたり</option>
          )}
        </select>
      </label>
    </>
  )

  return (
    <div className={compact ? 'space-y-3' : 'rm-card space-y-3 p-3'}>
      {isMobile ? (
        <div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--rm-border)] bg-[var(--rm-surface)] px-3 text-sm font-bold text-[var(--rm-text-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
            aria-expanded={filtersOpen}
          >
            <span>
              {valueLabel}で表示
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {filtersOpen && (
            <div className="mt-2 grid grid-cols-2 gap-2">{filterControls}</div>
          )}
        </div>
      ) : (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-2"
        >
          {filterControls}
        </div>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}

      {recordsLoading ? (
        <LoadingMessage />
      ) : allPoints.length === 0 ? (
        <p className="rounded-md border border-dashed border-[var(--rm-border)] bg-[var(--rm-surface-subtle)] px-3 py-6 text-center text-sm text-[var(--rm-text-muted)]">
          まだ記録がありません。
        </p>
      ) : (
        <>
          {skipped > 0 && (
            <p className="text-xs text-[var(--rm-text-muted)]">
              単位が異なる {skipped} 件はグラフから除外しています。
            </p>
          )}

          <div className={storeFilterSlotClass} aria-live="polite">
            {activeStoreFilter ? (
              <p className="flex min-w-0 flex-1 items-center gap-2">
                <span className="min-w-0 truncate">
                  <span className="font-bold text-[var(--rm-text-primary)]">
                    「{activeStoreFilter}」
                  </span>
                  の記録を表示中
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStore(null)
                    setSelectedRecordId(null)
                  }}
                  className="shrink-0 text-[var(--rm-text-muted)] underline hover:text-[var(--rm-text-primary)]"
                >
                  すべて表示
                </button>
              </p>
            ) : (
              <p>すべての店の推移（{valueLabel}）</p>
            )}
          </div>

          {points.length === 0 ? (
            <p className="rounded-md border border-dashed border-[var(--rm-border)] bg-[var(--rm-surface-subtle)] px-3 py-6 text-center text-sm text-[var(--rm-text-muted)]">
              この店の記録がありません。
            </p>
          ) : (
            <>
              <div
                ref={chartWrapRef}
                className="w-full rounded-md border border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] p-2"
                style={{ height: chartHeight }}
                onMouseMove={handleChartMouseMove}
                onClick={() => {
                  if (isMobile) setSelectedRecordId(null)
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartRows}
                    margin={{ top: 8, right: CHART_MARGIN_RIGHT, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--rm-border-subtle)"
                    />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: 'var(--rm-text-muted)' }}
                      tickMargin={6}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: 'var(--rm-text-muted)' }}
                      tickMargin={4}
                      width={44}
                      tickFormatter={(v: number) =>
                        Number.isFinite(v) ? String(Math.round(v * 10) / 10) : ''
                      }
                    />
                    <Line
                      type="linear"
                      dataKey="value"
                      name={valueLabel}
                      stroke="var(--rm-primary)"
                      strokeWidth={2.5}
                      connectNulls
                      isAnimationActive={false}
                      style={{ pointerEvents: 'none' }}
                      dot={(props) => {
                        const { cx, cy, index } = props
                        if (cx == null || cy == null || index == null) return null
                        const active = selectedIndex === index
                        const hitR = isMobile ? 18 : 14
                        const visR = isMobile ? 6 : 5
                        return (
                          <g key={`dot-${index}`}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={hitR}
                              fill="transparent"
                              style={{ cursor: 'pointer' }}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (isMobile) setSelectedRecordId(points[index]?.id ?? null)
                              }}
                            />
                            <circle
                              cx={cx}
                              cy={cy}
                              r={active ? visR + 2 : visR}
                              fill={active ? 'var(--rm-text-primary)' : 'var(--rm-primary)'}
                              stroke="var(--rm-surface)"
                              strokeWidth={2}
                              pointerEvents="none"
                            />
                          </g>
                        )
                      }}
                      activeDot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className={detailSlotClass} aria-live="polite">
                {selectedPoint ? (
                  <PointDetail point={selectedPoint} valueLabel={valueLabel} />
                ) : (
                  <p className="text-sm text-[var(--rm-text-muted)]">
                    {isMobile
                      ? '点を押すと、その日の値段と店が出ます。'
                      : 'グラフにマウスを重ねると、その日の値段と店が出ます。'}
                  </p>
                )}
              </div>
            </>
          )}

          <StoreList
            summaries={storeSummaries}
            selectedStore={activeStoreFilter}
            onSelectStore={(store) => {
              setSelectedStore(store)
              setSelectedRecordId(null)
            }}
          />
        </>
      )}
    </div>
  )
}

function PointDetail({
  point,
  valueLabel,
}: {
  point: TrendPoint
  valueLabel: string
}) {
  return (
    <div className="rounded-md border border-[var(--rm-border-subtle)] bg-[var(--rm-surface-subtle)] px-3 py-2.5 text-sm lg:flex lg:items-baseline lg:gap-4">
      <p className="min-w-0 truncate font-bold text-[var(--rm-text-primary)]">
        <span className="rm-amount mr-3">{point.date}</span>
        {point.store}
      </p>
      <p className="mt-1 font-bold tabular-nums lg:order-3 lg:mt-0 text-[var(--rm-text-primary)]">
        {formatYen(point.value, 2)}
        <span className="ml-1 text-xs font-normal text-[var(--rm-text-muted)]">
          {valueLabel}
        </span>
      </p>
      <p className="mt-0.5 text-xs text-[var(--rm-text-secondary)] lg:ml-auto lg:mt-0">
        {formatYen(point.price, 0)} / {point.amount}
        {unitLabel(point.unit)}
      </p>
    </div>
  )
}

function StoreList({
  summaries,
  selectedStore,
  onSelectStore,
}: {
  summaries: StoreSummary[]
  selectedStore: string | null
  onSelectStore: (store: string | null) => void
}) {
  const toggleStore = (store: string) => {
    onSelectStore(selectedStore === store ? null : store)
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-bold text-[var(--rm-text-secondary)]">
          店ごとの単価
        </h3>
        {summaries.length > 1 && (
          <p className="text-xs text-[var(--rm-text-muted)]">
            店を選ぶとグラフを絞り込みます
          </p>
        )}
      </div>
      <table className="mt-1 w-full table-fixed border-y border-[var(--rm-border-subtle)] text-sm">
        <thead className="text-xs text-[var(--rm-text-muted)]">
          <tr>
            <th className="px-2 py-2 text-left font-normal">店</th>
            <th className="w-12 px-1 py-2 text-right font-normal">件数</th>
            <th className="w-20 px-1 py-2 text-right font-normal">平均</th>
            <th className="w-20 px-2 py-2 text-right font-normal">最安</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--rm-border-subtle)] border-t border-[var(--rm-border-subtle)]">
          {summaries.map((s) => {
            const active = selectedStore === s.store
            return (
              <tr
                key={s.store}
                onClick={() => toggleStore(s.store)}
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
                      toggleStore(s.store)
                    }}
                    className={`block min-h-11 w-full truncate px-2 text-left font-bold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rm-focus)] lg:min-h-9 ${
                      active ? 'text-[var(--rm-primary)]' : ''
                    }`}
                  >
                    {s.store}
                  </button>
                </td>
                <td className="rm-amount text-right px-1">{s.count}</td>
                <td className="rm-amount text-right px-1 font-bold">
                  {formatYen(s.avg, 1)}
                </td>
                <td className="rm-amount text-right px-2">{formatYen(s.min, 1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
