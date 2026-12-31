import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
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
  priceBasisLabel,
  summarizeByStore,
  toChronologicalChartData,
  toTrendPoints,
  type PriceBasis,
  type TrendPoint,
} from '../utils/aggregate'
import { PriceSummaryTable } from './PriceSummaryTable'

type Props = {
  folderId: string
  folderName?: string
  /** When set, chart follows parent data (e.g. folder tab) without refetching. */
  records?: PriceRecord[]
  recordsLoading?: boolean
  compact?: boolean
  /** グラフだけを、置いた枠の高さいっぱいに出す（買い物メモ） */
  chartOnly?: boolean
  /** 選んだ点の内容を、隣の記録一覧で示せる幅では隠すためのクラス */
  detailClassName?: string
  /** 隣の記録一覧と選択を共有するとき。渡さなければこの中だけで選ぶ */
  selection?: {
    recordId: string | null
    onChange: (recordId: string | null) => void
  }
  /** Trends tab keep-alive: refetch records on app resume without remounting. */
  resumeSyncActive?: boolean
}

export function FolderTrendPanel({
  folderId,
  records: recordsProp,
  recordsLoading: recordsLoadingProp,
  compact = false,
  chartOnly = false,
  detailClassName = '',
  selection,
  resumeSyncActive = false,
}: Props) {
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const [fetchedRecords, setFetchedRecords] = useState<PriceRecord[]>([])
  const [fetchLoading, setFetchLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [unit, setUnit] = useState<PriceUnit>('g')
  const [basis, setBasis] = useState<PriceBasis>('per_100')
  const [ownRecordId, setOwnRecordId] = useState<string | null>(null)
  const selectedRecordId = selection ? selection.recordId : ownRecordId
  const setSelectedRecordId = selection?.onChange ?? setOwnRecordId
  const [selectedStore, setSelectedStore] = useState<string | null>(null)
  const initializedFolderRef = useRef<string | null>(null)
  const hadRecordsRef = useRef(false)
  const chartWrapRef = useRef<HTMLDivElement>(null)

  const Y_AXIS_WIDTH = 44
  const CHART_MARGIN_RIGHT = 8
  /** Reserves one line so chart position stays stable when toggling store filter. */
  const storeFilterSlotClass =
    'flex w-full min-h-[1.75rem] items-center text-sm text-[var(--rm-text-secondary)]'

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
  }, [folderId, unit, basis, setSelectedRecordId])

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

  const chartRows = useMemo(() => toChronologicalChartData(points), [points])

  const valueLabel = priceBasisLabel(unit, effectiveBasis)

  const skipped = records.filter((r) => r.unit !== unit).length
  const chartHeight = compact ? 220 : 240

  const handleChartMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isMobile || points.length === 0) return
    const el = chartWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const plotLeft = Y_AXIS_WIDTH
    const plotRight = CHART_MARGIN_RIGHT
    const x = e.clientX - rect.left - plotLeft
    const plotWidth = rect.width - plotLeft - plotRight
    if (plotWidth <= 0) return
    const ratio = Math.max(0, Math.min(1, x / plotWidth))
    const idx =
      points.length === 1 ? 0 : Math.round(ratio * (points.length - 1))
    setSelectedRecordId(points[idx]?.id ?? null)
  }

  // 選べるものが1つしかないときは、選ぶ部品を出さない
  const filterControls = (
    <div className="flex items-center gap-2">
      {unitsInFolder.length > 1 && (
        <select
          aria-label="単位"
          className="rm-field min-h-11 px-2 text-sm lg:min-h-9"
          value={unit}
          onChange={(e) => {
            const next = e.target.value as PriceUnit
            setUnit(next)
            if (!supportsPerHundred(next)) setBasis('per_unit')
          }}
        >
          {unitsInFolder.map((u) => (
            <option key={u} value={u}>
              {unitLabel(u)}
            </option>
          ))}
        </select>
      )}
      {supportsPerHundred(unit) && allPoints.length > 0 && (
        <SegmentedControl
          label="単価の基準"
          options={[
            { value: 'per_unit', label: `1${unitLabel(unit)}` },
            { value: 'per_100', label: `100${unitLabel(unit)}` },
          ]}
          value={effectiveBasis}
          onChange={setBasis}
          size="sm"
        />
      )}
    </div>
  )

  return (
    <div className={chartOnly ? 'h-full' : 'space-y-4'}>
      <section
        aria-label="単価の推移"
        className={`rm-card min-w-0 rounded-[var(--rm-radius-panel)] ${
          chartOnly
            ? 'flex h-full flex-col gap-3 p-4 xl:p-5'
            : 'space-y-2 p-3 sm:p-4'
        }`}
      >
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">
            単価の推移
            {chartOnly && (
              <span className="ml-2 text-sm font-normal text-[var(--rm-text-muted)]">
                {valueLabel}
              </span>
            )}
          </h3>
          {!chartOnly && filterControls}
        </div>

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
                単位が違う{skipped}件は、単位を切り替えると見られます。
              </p>
            )}

            {!chartOnly && (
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
                  <p>すべての店（{valueLabel}）</p>
                )}
              </div>
            )}

            {points.length === 0 ? (
              <p className="rounded-md border border-dashed border-[var(--rm-border)] bg-[var(--rm-surface-subtle)] px-3 py-6 text-center text-sm text-[var(--rm-text-muted)]">
                この店の記録がありません。
              </p>
            ) : (
              <>
                <div
                  ref={chartWrapRef}
                  className={`w-full [&_.recharts-wrapper_*]:outline-none ${
                    chartOnly ? 'relative min-h-52 flex-1' : ''
                  }`}
                  style={chartOnly ? undefined : { height: chartHeight }}
                  onMouseMove={handleChartMouseMove}
                  onClick={() => {
                    if (isMobile) setSelectedRecordId(null)
                  }}
                >
                  <div className={chartOnly ? 'absolute inset-0' : 'h-full'}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartRows}
                        margin={{
                          top: 8,
                          right: CHART_MARGIN_RIGHT,
                          left: 0,
                          bottom: 0,
                        }}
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
                            Number.isFinite(v)
                              ? String(Math.round(v * 10) / 10)
                              : ''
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
                            if (cx == null || cy == null || index == null)
                              return null
                            const active = selectedIndex === index
                            const hitR = isMobile ? 18 : 14
                            // 点が多いときは小さくして、線の動きを見えるようにする
                          const visR =
                            points.length > 30 ? 3 : isMobile ? 6 : 5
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
                                    if (isMobile)
                                      setSelectedRecordId(
                                        points[index]?.id ?? null,
                                      )
                                  }}
                                />
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={active ? visR + 2 : visR}
                                  fill={
                                    active
                                      ? 'var(--rm-text-primary)'
                                      : 'var(--rm-primary)'
                                  }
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
                </div>

                <div
                  className={`@container ${detailClassName}`}
                  aria-live="polite"
                >
                  {/* 点を選んでも下の表が動かないよう、選ぶ前から高さを空けておく */}
                  <div className="min-h-[4.25rem] @md:min-h-[2.75rem]">
                    {selectedPoint ? (
                      <PointDetail
                        point={selectedPoint}
                        valueLabel={valueLabel}
                      />
                    ) : (
                      <p className="text-sm text-[var(--rm-text-muted)]">
                        {isMobile
                          ? '点を押すと、その日の値段と店が出ます。'
                          : 'グラフにマウスを重ねると、その日の記録が分かります。'}
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </section>

      {!chartOnly && !recordsLoading && storeSummaries.length > 0 && (
        <PriceSummaryTable
          title="店別の単価"
          nameLabel="店"
          hint="店を選ぶとグラフを絞り込みます"
          rows={storeSummaries.map((summary) => ({
            key: summary.store,
            name: summary.store,
            count: summary.count,
            avg: summary.avg,
            min: summary.min,
          }))}
          selectedKey={activeStoreFilter}
          onSelect={(store) => {
            setSelectedStore(store)
            setSelectedRecordId(null)
          }}
        />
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
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-[var(--rm-surface-muted)] px-3 py-2.5 text-sm">
      <p className="w-full min-w-0 truncate font-bold @md:w-auto">
        <span className="rm-amount mr-3">{point.date}</span>
        {point.store}
      </p>
      <p className="rm-amount text-xs text-[var(--rm-text-secondary)] @md:ml-auto">
        {formatYen(point.price, 0)} / {point.amount}
        {unitLabel(point.unit)}
      </p>
      <p className="rm-amount font-bold">
        {formatYen(point.value, 2)}
        <span className="ml-1 text-xs font-normal text-[var(--rm-text-muted)]">
          {valueLabel}
        </span>
      </p>
    </div>
  )
}
