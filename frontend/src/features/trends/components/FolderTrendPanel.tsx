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
import { getCatalogRevisions } from '@/lib/catalogSync'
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
  formatShortRecordedAt,
  formatYen,
  supportsPerHundred,
  unitLabel,
} from '@/features/records/utils/unitPrice'
import {
  dateAxisLabels,
  dominantUnit,
  priceBasisLabel,
  summarizeByStore,
  toChronologicalChartData,
  toTrendPoints,
  yAxisWidthFor,
  type PriceBasis,
  type TrendPoint,
} from '../utils/aggregate'
import { INSIGHT_TABLE_CLASS, PriceSummaryTable } from './PriceSummaryTable'

type TrendView = {
  folderId: string
  /** null は、記録の多い単位に任せる */
  unit: PriceUnit | null
  basis: PriceBasis
  store: string | null
}

const SECTION_CLASS = {
  stack: 'space-y-2 p-3 sm:p-4',
  folder:
    'flex flex-col gap-2 p-3 sm:p-4 split:h-[calc(100%-1rem)] split:min-h-56',
  memo: 'flex h-full flex-col gap-3 p-4 xl:p-5',
}

const CHART_CLASS = {
  stack: 'h-60',
  folder: 'h-80 split:h-auto split:min-h-0 split:flex-1',
  memo: 'min-h-40 flex-1',
}

/**
 * folder では置いた側が行と列の幅を広げ縮めするので、はみ出しを切る枠で包む。
 * ほかの配置では枠を作らない
 */
const CHART_FRAME_CLASS = {
  stack: 'contents',
  folder:
    'max-split:contents split:col-span-2 split:min-h-0 split:overflow-hidden',
  memo: 'contents',
}
const TABLE_FRAME_CLASS = {
  ...CHART_FRAME_CLASS,
  folder:
    'max-split:contents split:row-start-2 split:min-h-0 split:overflow-hidden',
}

/** 記録の一覧が横に並ぶ幅では、選んだ記録は一覧の枠だけで示す */
const DETAIL_CLASS = {
  stack: '',
  folder: 'split:hidden',
  memo: 'hidden',
}

type Props = {
  folderId: string
  folderName?: string
  /** When set, chart follows parent data (e.g. folder tab) without refetching. */
  records?: PriceRecord[]
  recordsLoading?: boolean
  /**
   * stack … グラフと店別の単価を縦に並べる（スマホのタブ）
   * folder … 広い画面では、置いた側の2列グリッドの1段目いっぱいにグラフ、
   *   2段目の左に店別の単価を置く
   * memo … グラフだけを、置いた枠の高さいっぱいに出す
   */
  layout?: 'stack' | 'folder' | 'memo'
  /** 見出しに添える範囲（例: 直近10件） */
  note?: string
  /** 追加・変更した直後の記録。単位や店の絞り込みで隠れていたら見せる */
  revealRecord?: PriceRecord | null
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
  layout = 'stack',
  note,
  revealRecord = null,
  selection,
  resumeSyncActive = false,
}: Props) {
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const [fetched, setFetched] = useState<{
    folderId: string
    records: PriceRecord[]
  } | null>(null)
  const [fetchLoading, setFetchLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [savedView, setSavedView] = useState<TrendView | null>(null)
  // 単位・基準・店の選択は品目ごと。別の品目へ移ったら最初の状態に戻る
  const view: TrendView =
    savedView?.folderId === folderId
      ? savedView
      : { folderId, unit: null, basis: 'per_100', store: null }
  const updateView = (patch: Partial<Omit<TrendView, 'folderId'>>) =>
    setSavedView({ ...view, ...patch })

  const [revealed, setRevealed] = useState(revealRecord)
  if (revealRecord !== revealed) {
    setRevealed(revealRecord)
    if (revealRecord?.folder_id === folderId) {
      updateView({
        unit: revealRecord.unit,
        store: view.store === revealRecord.store_name ? view.store : null,
      })
    }
  }

  const [ownRecordId, setOwnRecordId] = useState<string | null>(null)
  const selectedRecordId = selection ? selection.recordId : ownRecordId
  const setSelectedRecordId = selection?.onChange ?? setOwnRecordId
  const chartWrapRef = useRef<HTMLDivElement>(null)

  const CHART_MARGIN_RIGHT = 8
  /** 年を付けた日付1つ分の幅 */
  const DATE_LABEL_WIDTH = 68
  /** Reserves one line so chart position stays stable when toggling store filter. */
  const storeFilterSlotClass =
    'flex w-full min-h-[1.75rem] items-center text-sm text-[var(--rm-text-secondary)]'

  const usesExternalRecords = recordsProp !== undefined
  const fetchGenerationRef = useRef(0)
  const fetchedRevisionRef = useRef<number | null>(null)

  const fetchRecordsFromServer = useCallback(async () => {
    if (usesExternalRecords) return
    const generation = ++fetchGenerationRef.current
    const userIdAtStart = getCurrentAuthUserId()
    if (!userIdAtStart) return
    fetchedRevisionRef.current = getCatalogRevisions().records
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
      setFetched({ folderId, records: list })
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

  // 裏にいる間に、ほかの画面で記録が変わっていたら取り直す
  useEffect(() => {
    if (!resumeSyncActive || usesExternalRecords) return
    const seen = fetchedRevisionRef.current
    if (seen == null || seen === getCatalogRevisions().records) return
    const frame = requestAnimationFrame(() => {
      void fetchRecordsFromServer()
    })
    return () => cancelAnimationFrame(frame)
  }, [fetchRecordsFromServer, resumeSyncActive, usesExternalRecords])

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

  const records = useMemo(
    () =>
      recordsProp ?? (fetched?.folderId === folderId ? fetched.records : []),
    [fetched, folderId, recordsProp],
  )
  // 取り直している間は、いまのグラフを出したままにする
  const recordsLoading =
    (recordsLoadingProp ?? fetchLoading) && records.length === 0
  const error = fetchError

  const unitsInFolder = useMemo(() => {
    return [...new Set(records.map((r) => r.unit.trim()).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'ja'),
    )
  }, [records])

  const unit =
    view.unit != null && unitsInFolder.includes(view.unit)
      ? view.unit
      : (dominantUnit(records) ?? 'g')
  const effectiveBasis: PriceBasis = supportsPerHundred(unit)
    ? view.basis
    : 'per_unit'

  const allPoints = useMemo(
    () => toTrendPoints(records, unit, effectiveBasis),
    [records, unit, effectiveBasis],
  )

  const storeSummaries = useMemo(() => summarizeByStore(allPoints), [allPoints])

  const activeStoreFilter = storeSummaries.some((s) => s.store === view.store)
    ? view.store
    : null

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

  // 目盛りの桁が増えても、左が切れないだけの幅を取る
  const yAxisWidth = yAxisWidthFor(points.map((point) => point.value))

  const chartRows = useMemo(() => toChronologicalChartData(points), [points])
  const [maxDateLabels, setMaxDateLabels] = useState(4)
  const dateLabels = useMemo(
    () =>
      dateAxisLabels(
        points.map((point) => point.date),
        maxDateLabels,
      ),
    [maxDateLabels, points],
  )

  const valueLabel = priceBasisLabel(unit, effectiveBasis)

  const skipped = records.filter((r) => r.unit !== unit).length

  const handleChartMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isMobile || points.length === 0) return
    const el = chartWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const plotLeft = yAxisWidth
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
            updateView({ unit: e.target.value as PriceUnit, store: null })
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
          onChange={(basis) => updateView({ basis })}
          size="sm"
        />
      )}
    </div>
  )

  return (
    <div
      className={
        layout === 'memo'
          ? 'h-full'
          : `flex flex-col gap-2 lg:gap-4 ${layout === 'folder' ? 'split:contents' : ''}`
      }
    >
      <div className={CHART_FRAME_CLASS[layout]}>
        <section
          aria-label="単価の推移"
          className={`rm-card min-w-0 rounded-[var(--rm-radius-panel)] ${SECTION_CLASS[layout]}`}
        >
          <div
            className={`flex min-h-9 items-center justify-between gap-2 ${layout === 'memo' ? '' : 'flex-wrap'}`}
          >
            <h3 className="shrink-0 font-bold">
              単価の推移
              {layout === 'memo' && (
                <span className="ml-2 text-sm font-normal text-[var(--rm-text-muted)]">
                  {note && `${note} `}
                  {valueLabel}
                </span>
              )}
            </h3>
            {layout === 'memo' ? (
              <p className="min-w-0 truncate text-sm" aria-live="polite">
                {selectedPoint && (
                  <>
                    <span className="rm-amount text-[var(--rm-text-muted)]">
                      {formatShortRecordedAt(selectedPoint.date)}
                    </span>{' '}
                    <span className="rm-amount font-bold">
                      {formatYen(selectedPoint.value, 1)}
                    </span>{' '}
                    {selectedPoint.store}
                  </>
                )}
              </p>
            ) : (
              filterControls
            )}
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

              {layout !== 'memo' && (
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
                          updateView({ store: null })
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
                    className={`relative w-full [&_.recharts-wrapper_*]:outline-none ${CHART_CLASS[layout]}`}
                    onMouseMove={handleChartMouseMove}
                    onClick={() => {
                      if (isMobile) setSelectedRecordId(null)
                    }}
                  >
                    <div className="absolute inset-0">
                      <ResponsiveContainer
                        width="100%"
                        height="100%"
                        onResize={(width) =>
                          setMaxDateLabels(
                            Math.max(
                              2,
                              Math.floor(
                                (width - yAxisWidth) / DATE_LABEL_WIDTH,
                              ),
                            ),
                          )
                        }
                      >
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
                            interval={0}
                            tickMargin={6}
                            tick={({ x, y, index }) => (
                              <text
                                x={x}
                                y={y}
                                dy="0.71em"
                                fontSize={12}
                                fill="var(--rm-text-muted)"
                                // 右端の点の日付が枠からはみ出さないようにする
                                textAnchor={
                                  index > 0 && index === dateLabels.length - 1
                                    ? 'end'
                                    : 'middle'
                                }
                              >
                                {dateLabels[index]}
                              </text>
                            )}
                          />
                          <YAxis
                            tick={{
                              fontSize: 12,
                              fill: 'var(--rm-text-muted)',
                            }}
                            tickMargin={4}
                            width={yAxisWidth}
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
                    className={`@container ${DETAIL_CLASS[layout]}`}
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
      </div>

      {layout !== 'memo' && storeSummaries.length > 0 && (
        <div className={TABLE_FRAME_CLASS[layout]}>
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
              updateView({ store })
              setSelectedRecordId(null)
            }}
            className={layout === 'folder' ? INSIGHT_TABLE_CLASS : ''}
          />
        </div>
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
