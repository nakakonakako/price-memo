import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { ChartLine, ChevronRight, GripVertical, X } from 'lucide-react'
import { DraggableCatalogItem } from '@/components/catalog/DraggableCatalogItem'
import { useTrashDragOptional } from '@/components/trash/TrashDragContext'
import { useMobileReorderOptional } from './MemoMobileReorderContext'
import {
  MemoMobileReorderA11yControls,
  MemoMobileReorderGestureRoot,
  MemoMobileReorderItemRegistrar,
} from './MemoMobileReorder'
import { DateInput } from '@/components/DateInput'
import { StoreField } from '@/components/StoreField'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { UnitField } from '@/features/records/components/UnitField'
import { createRecord } from '@/features/records/api/recordsApi'
import type { PriceRecord, PriceUnit } from '@/features/records/types'
import {
  formatShortRecordedAt,
  formatYen,
  todayISODate,
  unitLabel,
  unitsByUse,
} from '@/features/records/utils/unitPrice'
import { scrollToRecord } from '@/lib/scrollToRecord'
import { toUserMessage } from '@/lib/userError'
import {
  canCompareToStats,
  computeAllFolderStats,
  defaultBasis,
  valueLabelFor,
  comparisonDiffFontClass,
  diffVs,
  formatComparisonDiffLabel,
  isSameComparisonDiff,
  parseTrialPriceInput,
  recordsForStoreScope,
  trialDisplayValue,
  uniqueStoreNamesInRecords,
  type FolderStats,
} from '../utils/stats'

export type RecordStoreCandidate = {
  recordedAt: string
  storeName: string
}

type Props = {
  folderId: string
  folderName: string
  records: PriceRecord[]
  recordStoreCandidate?: RecordStoreCandidate | null
  forceOpen?: boolean
  onForceOpenHandled?: () => void
  rootRef?: (el: HTMLElement | null) => void
  onSaved: (record: PriceRecord) => void
  dragEnabled?: boolean
  mobileReorderEnabled?: boolean
  mobileReorderIndex?: number
  mobileReorderTotal?: number
  onRemoveFromMemo?: () => void
  onOpenFolder?: () => void
  /**
   * PCの2列表示で、比較の入力欄を出す右の枠（準備前は null）。
   * 省略すると、行のすぐ下に開く。入力途中の値はどちらもこの部品が持つ。
   */
  detailContainer?: HTMLElement | null
  selected?: boolean
  onSelect?: () => void
}

const FolderTrendPanel = lazy(() =>
  import('@/features/trends/components/FolderTrendPanel').then((m) => ({
    default: m.FolderTrendPanel,
  })),
)

/** 比べるための入力なので、Enter を押しても記録しない */
function ignoreEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.preventDefault()
}

export function FolderMemoCard({
  folderId,
  folderName,
  records,
  recordStoreCandidate = null,
  forceOpen = false,
  onForceOpenHandled,
  rootRef,
  onSaved,
  dragEnabled = true,
  mobileReorderEnabled = false,
  mobileReorderIndex = 0,
  mobileReorderTotal = 1,
  onRemoveFromMemo,
  onOpenFolder,
  detailContainer,
  selected = false,
  onSelect,
}: Props) {
  const isSplit = detailContainer !== undefined
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const listItemRef = useRef<HTMLElement | null>(null)
  const [listItemEl, setListItemEl] = useState<HTMLElement | null>(null)
  const mobileReorder = useMobileReorderOptional()
  const trashDrag = useTrashDragOptional()
  const registerDragItem = trashDrag?.registerItem
  const isReordering = (mobileReorder?.dragging || trashDrag?.dragging) ?? false
  const shift =
    mobileReorder?.shiftOf(folderId) || trashDrag?.shiftOf(folderId) || 0
  const isReorderLifted =
    mobileReorderEnabled && mobileReorder?.activeId === folderId
  const compactListDisplay =
    mobileReorderEnabled && (mobileReorder?.compactListDisplay ?? false)
  const displayName = folderName

  useEffect(() => {
    registerDragItem?.(folderId, listItemEl)
    return () => registerDragItem?.(folderId, null)
  }, [folderId, listItemEl, registerDragItem])
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [unitChoice, setUnitChoice] = useState<PriceUnit | null>(null)
  const [price, setPrice] = useState('')
  const [compareStore, setCompareStore] = useState('')
  /** null は、まだ自分で選んでいない */
  const [recordStoreChoice, setRecordStoreChoice] = useState<string | null>(
    null,
  )
  const recordStoreId = useId()
  const [note, setNote] = useState('')
  const [recordedAt, setRecordedAt] = useState(todayISODate())
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [statsUnit, setStatsUnit] = useState<PriceUnit | null>(null)

  const compareStoreCandidates = useMemo(
    () => uniqueStoreNamesInRecords(records),
    [records],
  )

  const [recordsSnapshot, setRecordsSnapshot] = useState(records)
  if (records !== recordsSnapshot) {
    setRecordsSnapshot(records)
    const selected = compareStore.trim()
    if (selected && !records.some((r) => r.store_name === selected)) {
      setCompareStore('')
    }
  }

  const statsRecords = useMemo(
    () => recordsForStoreScope(records, compareStore),
    [records, compareStore],
  )
  const allStats = useMemo(
    () => computeAllFolderStats(statsRecords),
    [statsRecords],
  )
  const preferredUnits = useMemo(() => unitsByUse(records), [records])
  const unit = unitChoice ?? preferredUnits[0] ?? 'g'
  const activeStats: FolderStats | null = useMemo(() => {
    if (allStats.length === 0) return null
    if (statsUnit) {
      return allStats.find((s) => s.unit === statsUnit) ?? null
    }
    return allStats.find((s) => s.unit === unit) ?? allStats[0]
  }, [allStats, statsUnit, unit])

  const isOpen = isSplit ? selected : open || forceOpen

  useEffect(() => {
    if (!forceOpen) return
    const frame = requestAnimationFrame(() => {
      setError(null)
      setSavedMsg(null)
      onForceOpenHandled?.()
    })
    return () => cancelAnimationFrame(frame)
  }, [forceOpen, onForceOpenHandled])

  const priceN = parseTrialPriceInput(price)
  const amountN = Number(amount)
  const compareOk = canCompareToStats(unit, activeStats)
  const trialBasis =
    compareOk && activeStats ? activeStats.basis : defaultBasis(unit)
  const trialValue =
    priceN != null ? trialDisplayValue(priceN, amountN, unit, trialBasis) : null
  const showStatDiffs =
    isOpen &&
    !compactListDisplay &&
    compareOk &&
    activeStats != null &&
    trialValue != null

  const fieldClass = 'rm-field w-full px-2.5 py-2 text-sm'
  // PCの比較欄は、店頭の値段を打ち込むところを少し大きく見せる
  const trialInputSize = isSplit ? 'py-2 text-base' : 'py-2 text-sm'

  const setTrialUnit = (next: PriceUnit) => {
    setUnitChoice(next)
    setStatsUnit(next)
  }

  const handleStatsUnitChange = (next: PriceUnit, e: MouseEvent) => {
    e.stopPropagation()
    setTrialUnit(next)
  }

  const handleOpen = () => {
    if (isSplit) {
      onSelect?.()
      return
    }
    setOpen((v) => !v)
    setError(null)
    setSavedMsg(null)
  }

  const handleOpenKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    handleOpen()
  }

  // 選ぶまでは、同じ日に最後に記録した店を入れておく
  const recordStore =
    recordStoreChoice ??
    (recordStoreCandidate?.recordedAt === recordedAt
      ? recordStoreCandidate.storeName
      : '')

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSavedMsg(null)
    if (!recordStore.trim()) {
      setError('記録先の店を選んでください')
      return
    }
    if (price.trim() === '') {
      setError('価格は 0 以上の整数（円）で入力してください')
      return
    }
    const savePrice = Number(price)
    if (
      !Number.isFinite(savePrice) ||
      savePrice < 0 ||
      !Number.isInteger(savePrice)
    ) {
      setError('価格は 0 以上の整数（円）で入力してください')
      return
    }
    if (!Number.isFinite(amountN) || amountN <= 0) {
      setError('内容量は 0 より大きくしてください')
      return
    }
    if (!unit.trim()) {
      setError('単位を入力してください')
      return
    }
    if (!recordedAt) {
      setError('確認日を入力してください')
      return
    }

    setSaving(true)
    try {
      const created = await createRecord({
        folder_id: folderId,
        recorded_at: recordedAt,
        store_name: recordStore,
        price: savePrice,
        amount: amountN,
        unit: unit.trim(),
        note: note.trim() || null,
      })
      setSavedMsg('記録しました')
      setNote('')
      setStatsUnit(created.unit)
      onSaved(created)
    } catch (err) {
      setError(toUserMessage(err, '保存に失敗しました。'))
    } finally {
      setSaving(false)
    }
  }

  const noStatsMessage =
    records.length > 0 && compareStore.trim() ? 'この店の記録なし' : '記録なし'

  const unitToggle = allStats.length > 1 && (
    <div
      role="group"
      aria-label="単位"
      className="flex flex-wrap gap-1"
      data-no-trash-drag
    >
      {allStats.map(({ unit: statUnit }) => (
        <button
          key={statUnit}
          type="button"
          aria-pressed={statUnit === activeStats?.unit}
          onClick={(e) => handleStatsUnitChange(statUnit, e)}
          className={`min-h-9 min-w-11 rounded-md border px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)] lg:min-h-8 ${
            statUnit === activeStats?.unit
              ? 'border-[var(--rm-primary)] bg-[var(--rm-primary-subtle)] text-[var(--rm-primary)]'
              : 'border-[var(--rm-border)] text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-subtle)]'
          }`}
        >
          {unitLabel(statUnit)}
        </button>
      ))}
    </div>
  )

  const historyButton = onOpenFolder && (
    <Button
      variant="secondary"
      onClick={onOpenFolder}
      className="px-3 text-sm"
      title="フォルダで記録を見る"
    >
      <ChartLine aria-hidden="true" className="h-4 w-4" />
      履歴
    </Button>
  )

  const compareStoreField = (
    <StoreField
      value={compareStore}
      onChange={setCompareStore}
      allowRegister={false}
      candidateNames={compareStoreCandidates}
      placeholder="すべての店と比較"
      clearable
      clearFitsInput
      clearAriaLabel="比較店舗をクリア"
      className={fieldClass}
    />
  )

  const trialHint = activeStats
    ? '値段と内容量を入れると比べられます'
    : '値段と内容量を入れると記録できます'

  const compareForm = (
    <form
      onSubmit={(e) => void handleSave(e)}
      className={`space-y-3 ${isSplit ? '' : 'border-t border-[var(--rm-border-subtle)] px-3 py-3'} ${compactListDisplay ? 'hidden' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      {!isSplit && (
        <>
          <div className="flex justify-end gap-2">
            {historyButton}
            {onRemoveFromMemo && (
              <Button
                variant="danger"
                onClick={onRemoveFromMemo}
                className="border border-[var(--rm-danger-border)] text-sm"
                title="メモから外す（記録は残ります）"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                外す
              </Button>
            )}
          </div>
          <label className="block min-w-0 space-y-1">
            <span className="text-sm text-[var(--rm-text-secondary)]">
              比べる店
            </span>
            {compareStoreField}
          </label>
        </>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2 gap-y-3 sm:gap-x-3">
        <label className="min-w-0 space-y-1">
          <span className="text-sm text-[var(--rm-text-secondary)]">値段</span>
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-[var(--rm-text-muted)]">
              ¥
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              aria-label="値段"
              className={`rm-field w-full pl-7 pr-2.5 ${trialInputSize}`}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              onKeyDown={ignoreEnter}
            />
          </div>
        </label>

        <UnitField
          value={unit}
          onChange={setTrialUnit}
          preferredUnits={preferredUnits}
          className="w-full border-0 bg-transparent px-1 py-2 text-sm outline-none"
          customInputClassName={fieldClass}
        >
          {({ select, customInput }) => (
            <div className="min-w-0 space-y-1">
              <span className="text-sm text-[var(--rm-text-secondary)]">
                内容量
              </span>
              <div className="rm-field flex min-w-0 overflow-hidden">
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  aria-label="内容量"
                  className={`min-w-0 flex-1 border-0 bg-transparent px-2 outline-none ${trialInputSize}`}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onKeyDown={ignoreEnter}
                />
                <div className="w-16 shrink-0 border-l border-[var(--rm-border-subtle)] bg-[var(--rm-surface-subtle)] [&_select]:h-full [&_select]:border-0 [&_select]:bg-transparent [&_select]:py-2 [&_select]:text-sm">
                  {select}
                </div>
              </div>
              {customInput}
            </div>
          )}
        </UnitField>
      </div>

      {isSplit ? (
        <TrialResult
          trialValue={trialValue}
          valueLabel={valueLabelFor(unit, trialBasis)}
          stats={compareOk ? activeStats : null}
          hint={trialHint}
        />
      ) : trialValue == null ? (
        <p className="text-sm text-[var(--rm-text-muted)] [word-break:auto-phrase]">
          {trialHint}
        </p>
      ) : (
        <p className="text-sm text-[var(--rm-text-secondary)]">
          単価{' '}
          <span className="rm-amount font-bold text-[var(--rm-text-primary)]">
            {formatYen(trialValue, 1)}
          </span>{' '}
          {valueLabelFor(unit, trialBasis)}
        </p>
      )}

      {/* 上は比べるだけの入力、線から下は記録するための入力 */}
      <div className="space-y-3 border-t border-[var(--rm-border-subtle)] pt-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <label
              htmlFor={recordStoreId}
              className="text-[var(--rm-text-secondary)]"
            >
              記録先の店
            </label>
            <button
              type="button"
              data-no-trash-drag
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((v) => !v)}
              className="flex items-center gap-1 rounded-sm text-xs text-[var(--rm-text-muted)] hover:text-[var(--rm-text-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)] max-lg:min-h-9"
            >
              <ChevronRight
                aria-hidden="true"
                className={`h-4 w-4 transition-transform ${detailsOpen ? 'rotate-90' : ''}`}
              />
              日付・補足
            </button>
          </div>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <StoreField
                id={recordStoreId}
                value={recordStore}
                onChange={setRecordStoreChoice}
                listInFlow={!isSplit}
                className={fieldClass}
              />
            </div>
            <Button
              type="submit"
              disabled={saving || trialValue == null}
              className="shrink-0"
            >
              {saving ? '保存中...' : '記録する'}
            </Button>
          </div>
        </div>

        {detailsOpen ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="min-w-0 space-y-1">
              <span className="text-sm text-[var(--rm-text-secondary)]">
                確認日
              </span>
              <DateInput
                wrapClassName="px-2.5"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
              />
            </label>
            <label className="min-w-0 space-y-1 sm:col-span-1">
              <span className="text-sm text-[var(--rm-text-secondary)]">
                補足
              </span>
              <input
                type="text"
                className={fieldClass}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder=""
              />
            </label>
          </div>
        ) : null}
      </div>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {savedMsg && (
        <p role="status" className="text-sm text-[var(--rm-success)]">
          {savedMsg}
        </p>
      )}
    </form>
  )

  const setLiRef = (el: HTMLElement | null) => {
    listItemRef.current = el
    setListItemEl(el)
    rootRef?.(el)
  }

  return (
    <li
      className="list-none"
      ref={setLiRef}
      data-selected={isSplit && selected}
    >
      {/* 位置を測る li は動かさず、中身だけを落とす位置に合わせてずらす */}
      <div
        className={
          isReordering ? 'transition-transform duration-200 ease-out' : ''
        }
        style={
          shift === 0 ? undefined : { transform: `translateY(${shift}px)` }
        }
        data-reorder-shift={shift === 0 ? undefined : shift}
      >
        {mobileReorderEnabled && (
          <>
            <MemoMobileReorderItemRegistrar
              folderId={folderId}
              rootRef={listItemEl}
            />
          </>
        )}
        {isReorderLifted && (
          <div
            aria-hidden
            className="rounded-lg border-2 border-dashed border-[var(--rm-primary-border)] bg-[var(--rm-surface-subtle)]"
            style={
              mobileReorder?.activePlaceholderHeight != null
                ? { height: mobileReorder.activePlaceholderHeight }
                : { minHeight: '4.5rem' }
            }
          />
        )}
        <div className="relative flex min-w-0 items-start gap-0.5">
          <MemoMobileReorderGestureRoot
            folderId={folderId}
            cardRootRef={listItemRef}
          >
            <div
              className={`min-w-0 flex-1 ${
                isReorderLifted ? 'absolute inset-x-0 top-0 opacity-0' : ''
              }`}
              aria-hidden={isReorderLifted ? true : undefined}
            >
              <DraggableCatalogItem
                dragEnabled={dragEnabled}
                payload={{ kind: 'memo-folder', id: folderId }}
                onClick={isMobile ? undefined : handleOpen}
                onDelete={() => onRemoveFromMemo?.()}
                className={`overflow-hidden rounded-lg transition-colors ${
                  isMobile
                    ? 'bg-[var(--rm-surface-subtle)]'
                    : isSplit && selected
                      ? // 選択中の色は一覧の側で滑らせる。ドラッグ中だけ行に付ける
                        isReordering
                        ? 'bg-[var(--rm-primary-subtle)]'
                        : 'cursor-pointer'
                      : 'cursor-pointer hover:bg-[var(--rm-surface-muted)]'
                } ${compactListDisplay ? 'select-none' : ''}`}
              >
                <div className="px-2 py-2.5 lg:px-3">
                  {isMobile ? (
                    <div className="space-y-2">
                      <div className="relative flex min-w-0 items-center gap-1">
                        <GripVertical
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 text-[var(--rm-text-muted)]"
                        />
                        <div
                          data-memo-card-toggle
                          role="button"
                          tabIndex={0}
                          aria-expanded={isOpen}
                          className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
                          onClick={handleOpen}
                          onKeyDown={handleOpenKeyDown}
                        >
                          <p
                            data-memo-compact-title
                            className="min-w-0 flex-1 truncate text-left text-base font-bold text-[var(--rm-text-primary)]"
                          >
                            {displayName}
                          </p>
                          <ChevronRight
                            aria-hidden="true"
                            className={`h-5 w-5 shrink-0 text-[var(--rm-text-muted)] transition-transform ${
                              isOpen && !compactListDisplay ? 'rotate-90' : ''
                            }`}
                          />
                        </div>
                        {mobileReorderEnabled && (
                          <MemoMobileReorderA11yControls
                            folderId={folderId}
                            folderName={displayName}
                            index={mobileReorderIndex}
                            total={mobileReorderTotal}
                          />
                        )}
                      </div>

                      {activeStats ? (
                        <div
                          data-memo-card-toggle
                          className={`cursor-pointer text-center ${compactListDisplay ? 'hidden' : ''}`}
                          onClick={handleOpen}
                        >
                          <MemoStatsGrid
                            activeStats={activeStats}
                            showStatDiffs={showStatDiffs}
                            trialValue={trialValue}
                          />
                          {!isOpen &&
                            (compareStore.trim() || activeStats.latestDate) && (
                              <div
                                className={`mt-0.5 text-xs text-[var(--rm-text-muted)] ${MOBILE_MEMO_STATS_GRID_CLASS}`}
                              >
                                <p className="col-span-2 truncate pl-6 text-left">
                                  {activeStats.valueLabel}
                                  {compareStore.trim() && (
                                    <span className="ml-2">
                                      {compareStore.trim()}
                                    </span>
                                  )}
                                </p>
                                <p className="text-center">
                                  {activeStats.latestDate}
                                </p>
                              </div>
                            )}
                        </div>
                      ) : (
                        <p
                          className={`pl-6 text-sm text-[var(--rm-text-muted)] ${compactListDisplay ? 'hidden' : ''}`}
                        >
                          {noStatsMessage}
                        </p>
                      )}
                      {isOpen && !compactListDisplay && unitToggle}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <GripVertical
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 cursor-grab text-[var(--rm-text-muted)]"
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isOpen}
                        onKeyDown={handleOpenKeyDown}
                        className="min-w-0 flex-1 rounded-sm focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
                      >
                        <p className="truncate font-bold text-[var(--rm-text-primary)]">
                          {displayName}
                        </p>
                        {(isSplit || !isOpen) && activeStats && (
                          <div className="flex gap-3 text-xs text-[var(--rm-text-muted)]">
                            {/* 絞っているときは店の名前を優先する */}
                            {!(isSplit && compareStore.trim()) && (
                              <span
                                className={`rm-amount ${isSplit ? 'max-xl:hidden' : ''}`}
                              >
                                {activeStats.latestDate}
                              </span>
                            )}
                            <span className="shrink-0">
                              {activeStats.valueLabel}
                            </span>
                            {compareStore.trim() && (
                              <p className="truncate">{compareStore.trim()}</p>
                            )}
                          </div>
                        )}
                      </div>
                      {activeStats ? (
                        <MemoStatsGrid
                          activeStats={activeStats}
                          showStatDiffs={showStatDiffs && !isSplit}
                          trialValue={trialValue}
                          desktop
                        />
                      ) : (
                        <p className="shrink-0 text-sm text-[var(--rm-text-muted)]">
                          {noStatsMessage}
                        </p>
                      )}
                      {isSplit && onRemoveFromMemo && (
                        <IconButton
                          Icon={X}
                          label={`${displayName}をメモから外す`}
                          tone="danger"
                          onClick={onRemoveFromMemo}
                        />
                      )}
                    </div>
                  )}
                </div>

                {!isSplit && isOpen && compareForm}
              </DraggableCatalogItem>
            </div>
          </MemoMobileReorderGestureRoot>
        </div>
      </div>
      {/* 右の枠での操作が行のドラッグにならないよう、ドラッグの部品の外から出す */}
      {isSplit &&
        selected &&
        detailContainer != null &&
        createPortal(
          <div className="grid gap-4 2xl:h-full 2xl:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] 2xl:grid-rows-[auto_minmax(0,1fr)]">
            <div className="rm-card min-w-0 space-y-4 rounded-[var(--rm-radius-panel)] p-4 xl:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 flex-1 basis-40 text-lg font-bold text-[var(--rm-text-primary)] [overflow-wrap:anywhere]">
                  {displayName}
                </h2>
                {/* 店が1つだけなら、絞っても変わらない */}
                {compareStoreCandidates.length > 1 && (
                  <div
                    role="group"
                    aria-label="比べる店"
                    className="w-40 max-xl:order-last max-xl:w-full"
                  >
                    {compareStoreField}
                  </div>
                )}
                {historyButton}
              </div>
              {unitToggle}
              {compareForm}
            </div>
            {activeStats && (
              <MemoRecords
                // 単位を変えたら、グラフの単位と選択も最初から始める
                key={activeStats.unit}
                folderId={folderId}
                records={statsRecords.filter(
                  (r) => r.unit === activeStats.unit,
                )}
                valueLabel={activeStats.valueLabel}
              />
            )}
          </div>,
          detailContainer,
        )}
    </li>
  )
}

/** 店頭で見るのは最近の動きだけでよい。長い推移はフォルダで見る */
const MEMO_CHART_LIMIT = 10

/**
 * 比べた値段の元になった記録と、その推移。広い画面では、比較欄の下にグラフ、
 * 右に記録を置く。グラフと記録は選択を共有する。
 */
function MemoRecords({
  folderId,
  records,
  valueLabel,
}: {
  folderId: string
  records: PriceRecord[]
  valueLabel: string
}) {
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const focusFromChart = useCallback((recordId: string | null) => {
    setFocusedId(recordId)
    scrollToRecord(listRef.current, recordId)
  }, [])
  const selection = useMemo(
    () => ({ recordId: focusedId, onChange: focusFromChart }),
    [focusFromChart, focusedId],
  )
  const sorted = useMemo(
    () =>
      [...records].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)),
    [records],
  )

  const recent = useMemo(() => sorted.slice(0, MEMO_CHART_LIMIT), [sorted])

  return (
    <>
      {/* 入りきらない記録はこの中でスクロールする */}
      <section
        aria-label="記録"
        className="rm-card flex min-w-0 flex-col rounded-[var(--rm-radius-panel)] p-4 max-2xl:order-last xl:p-5 2xl:col-start-2 2xl:row-span-2 2xl:row-start-1 2xl:max-h-full 2xl:self-start"
      >
        <h3 className="font-bold">
          記録
          <span className="ml-2 text-sm font-normal text-[var(--rm-text-muted)]">
            {records.length}件（{valueLabel}）
          </span>
        </h3>
        <ul
          ref={listRef}
          className="rm-scrollbar-stable -mx-2 mt-2 min-h-0 divide-y divide-[var(--rm-border-subtle)] border-t border-[var(--rm-border-subtle)] 2xl:-mr-4 2xl:overflow-y-auto"
        >
          {sorted.map((record) => {
            const value = trialDisplayValue(
              record.price,
              record.amount,
              record.unit,
              defaultBasis(record.unit),
            )
            return (
              <li
                key={record.id}
                data-record-id={record.id}
                onMouseEnter={() => setFocusedId(record.id)}
                className={`flex items-baseline gap-3 rounded-md px-2 py-2 transition-colors ${
                  record.id === focusedId
                    ? 'bg-[var(--rm-surface-subtle)] shadow-[inset_0_0_0_1px_var(--rm-primary-border)]'
                    : ''
                }`}
              >
                <span className="rm-amount w-16 shrink-0 text-sm text-[var(--rm-text-muted)]">
                  {formatShortRecordedAt(record.recorded_at)}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {record.store_name}
                </span>
                <span className="rm-amount hidden text-sm text-[var(--rm-text-secondary)] xl:inline">
                  {formatYen(record.price, 0)} / {record.amount}
                  {unitLabel(record.unit)}
                </span>
                {value != null && (
                  <span className="rm-amount w-16 text-right font-bold">
                    {formatYen(value, 1)}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </section>
      {/* 1件だけでは推移にならない */}
      {records.length > 1 && (
        <div className="min-w-0 2xl:h-full 2xl:max-h-80 2xl:min-h-56">
          <Suspense
            fallback={
              <div className="rm-card h-full rounded-[var(--rm-radius-panel)] p-5">
                <LoadingMessage />
              </div>
            }
          >
            <FolderTrendPanel
              folderId={folderId}
              records={recent}
              selection={selection}
              note={
                records.length > recent.length
                  ? `直近${recent.length}件`
                  : undefined
              }
              layout="memo"
            />
          </Suspense>
        </div>
      )}
    </>
  )
}

const MOBILE_MEMO_STATS_GRID_CLASS =
  'grid min-w-0 w-full max-w-full grid-cols-3 gap-x-1 gap-y-0.5'

function MemoStatsGrid({
  activeStats,
  showStatDiffs,
  trialValue,
  desktop = false,
}: {
  activeStats: FolderStats
  showStatDiffs: boolean
  trialValue: number | null
  desktop?: boolean
}) {
  const gridClass = desktop
    ? 'grid w-36 shrink-0 grid-cols-2 gap-x-2 text-right xl:w-60 xl:grid-cols-3'
    : MOBILE_MEMO_STATS_GRID_CLASS
  return (
    <div className={desktop ? 'shrink-0' : 'min-w-0 text-center'}>
      <div className={gridClass}>
        <StatCell
          label="平均"
          value={activeStats.avg}
          desktop={desktop}
          trialDiff={
            showStatDiffs && trialValue != null
              ? diffVs(trialValue, activeStats.avg)
              : undefined
          }
        />
        <StatCell
          label="最安"
          value={activeStats.min}
          highlightMin={!showStatDiffs}
          desktop={desktop}
          trialDiff={
            showStatDiffs && trialValue != null
              ? diffVs(trialValue, activeStats.min)
              : undefined
          }
        />
        <StatCell
          label="直近"
          value={activeStats.latest}
          desktop={desktop}
          className={desktop ? 'hidden xl:block' : ''}
          trialDiff={
            showStatDiffs && trialValue != null
              ? diffVs(trialValue, activeStats.latest)
              : undefined
          }
        />
      </div>
    </div>
  )
}

function StatCell({
  label,
  value,
  highlightMin,
  trialDiff,
  desktop = false,
  className = '',
}: {
  label: string
  value: number
  highlightMin?: boolean
  trialDiff?: number
  desktop?: boolean
  className?: string
}) {
  const comparing = trialDiff != null
  const displayLabel = comparing ? `${label}比` : label
  const diffLabel = comparing ? formatComparisonDiffLabel(trialDiff) : null

  const statMainClass = `font-bold tabular-nums leading-tight ${
    desktop ? 'text-base' : 'text-lg'
  } ${highlightMin ? 'text-[var(--rm-success)]' : 'text-[var(--rm-text-primary)]'}`

  return (
    <div className={`min-w-0 px-0.5 ${className}`}>
      <p className="truncate text-xs text-[var(--rm-text-muted)]">
        {displayLabel}
      </p>
      {comparing && diffLabel ? (
        <>
          <p
            className={`font-bold ${diffColorClass(trialDiff)} ${comparisonDiffFontClass(diffLabel, desktop)}`}
          >
            {diffLabel}
          </p>
          <p className="truncate text-xs tabular-nums text-[var(--rm-text-muted)]">
            {formatYen(value, 1)}
          </p>
        </>
      ) : (
        <p className={statMainClass}>{formatYen(value, 1)}</p>
      )}
    </div>
  )
}

/**
 * PCの比較欄の結果。平均などの値そのものは左の一覧にあるので、差だけを出す。
 * 入力の前後で下の欄が動かないよう、高さを先に取っておく。
 */
function TrialResult({
  trialValue,
  valueLabel,
  stats,
  hint,
}: {
  trialValue: number | null
  valueLabel: string
  stats: FolderStats | null
  hint: string
}) {
  const diffs =
    trialValue != null && stats
      ? [
          { label: '平均比', diff: diffVs(trialValue, stats.avg) },
          { label: '最安比', diff: diffVs(trialValue, stats.min) },
          { label: '直近比', diff: diffVs(trialValue, stats.latest) },
        ]
      : []
  return (
    <div className="@container rounded-md bg-[var(--rm-surface-subtle)] px-2">
      <div className="flex min-h-28 items-center @md:min-h-[4.5rem]">
        {trialValue == null ? (
          <p className="w-full text-center text-sm text-[var(--rm-text-muted)] [word-break:auto-phrase]">
            {hint}
          </p>
        ) : (
          <dl className="grid w-full grid-cols-3 gap-x-1 gap-y-2 text-center @md:gap-x-2 @md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div className="@max-md:col-span-3">
              <dt className="text-xs text-[var(--rm-text-muted)]">
                単価（{valueLabel}）
              </dt>
              <dd className="text-xl leading-tight font-bold tabular-nums">
                {formatYen(trialValue, 1)}
              </dd>
            </div>
            {diffs.map(({ label, diff }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-[var(--rm-text-muted)]">{label}</dt>
                <dd
                  className={`font-bold @md:text-lg ${diffColorClass(diff)} ${comparisonDiffFontClass(formatComparisonDiffLabel(diff), false)}`}
                >
                  {formatComparisonDiffLabel(diff)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}

function diffColorClass(diff: number) {
  if (isSameComparisonDiff(diff)) return 'text-[var(--rm-text-muted)]'
  return diff < -0.005 ? 'text-[var(--rm-success)]' : 'text-[var(--rm-warning)]'
}
