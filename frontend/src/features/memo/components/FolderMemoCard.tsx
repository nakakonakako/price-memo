import {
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
import { ChevronRight, Folder, GripVertical, ListX, X } from 'lucide-react'
import { DraggableCatalogItem } from '@/components/catalog/DraggableCatalogItem'
import { useTrashDragOptional } from '@/components/trash/TrashDragContext'
import { MemoTrend, PastPrices } from './MemoDetail'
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
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { UnitField } from '@/features/records/components/UnitField'
import { createRecord } from '@/features/records/api/recordsApi'
import type { PriceRecord, PriceUnit } from '@/features/records/types'
import {
  formatYen,
  todayISODate,
  unitLabel,
  unitsByUse,
} from '@/features/records/utils/unitPrice'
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
  /** 日をまたいで開いたままでも合うよう、一覧の側から渡す */
  today?: string
}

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
  today = todayISODate(),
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
  /** null は今日。日をまたいでも、前の日のまま残さない */
  const [recordedAtChoice, setRecordedAtChoice] = useState<string | null>(null)
  const recordedAt = recordedAtChoice ?? today
  /** スマホでは、比べるだけのときに場所を取らないよう、記録の入力を閉じておく */
  const [recordOpen, setRecordOpen] = useState(false)
  const recordFieldsRef = useRef<HTMLDivElement>(null)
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

  const clearMessages = () => {
    setError(null)
    setSavedMsg(null)
  }
  // 閉じたり別の品目に移ったりしたら、前の結果は残さない
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    clearMessages()
    setRecordOpen(false)
  }
  // 画面の向きが変わって1列になっても、入力していた品目を開いたままにする
  const [wasSplit, setWasSplit] = useState(isSplit)
  if (isSplit !== wasSplit) {
    setWasSplit(isSplit)
    if (!isSplit) setOpen(selected)
  }

  useEffect(() => {
    if (!forceOpen) return
    const frame = requestAnimationFrame(() => {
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
    isOpen && compareOk && activeStats != null && trialValue != null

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
    onSelect?.()
    if (!isSplit) setOpen((v) => !v)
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
    clearMessages()
    if (!recordStore.trim()) {
      setError('店を入力してください')
      return
    }
    if (price.trim() === '') {
      setError('値段は0以上の整数で入力してください')
      return
    }
    const savePrice = Number(price)
    if (
      !Number.isFinite(savePrice) ||
      savePrice < 0 ||
      !Number.isInteger(savePrice)
    ) {
      setError('値段は0以上の整数で入力してください')
      return
    }
    if (!Number.isFinite(amountN) || amountN <= 0) {
      setError('内容量は0より大きい数で入力してください')
      return
    }
    if (!unit.trim()) {
      setError('単位を入力してください')
      return
    }
    if (!recordedAt) {
      setError('日付を入力してください')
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
      setRecordOpen(false)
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
    <Button variant="secondary" onClick={onOpenFolder} className="px-3 text-sm">
      <Folder aria-hidden="true" className="h-4 w-4" />
      フォルダで見る
    </Button>
  )

  const compareStoreField = (
    <StoreField
      value={compareStore}
      onChange={setCompareStore}
      allowRegister={false}
      candidateNames={compareStoreCandidates}
      placeholder="店で絞り込む"
      clearable
      clearFitsInput
      clearAriaLabel="店の絞り込みを解除"
      className={fieldClass}
    />
  )

  const trialInputs = (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2 gap-y-3 sm:gap-x-3">
      <label className="min-w-0 max-lg:space-y-0.5 lg:space-y-1">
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
          <div className="min-w-0 max-lg:space-y-0.5 lg:space-y-1">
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
  )

  // 値段と内容量が入るまでは出さない
  const trialUnitPrice = trialValue != null && (
    <p className="flex items-baseline gap-2">
      <span className="text-sm text-[var(--rm-text-secondary)]">単価</span>
      <span className="rm-amount text-xl font-bold">
        {formatYen(trialValue, 1)}
        <span className="ml-1 text-sm font-normal text-[var(--rm-text-muted)]">
          {valueLabelFor(unit, trialBasis)}
        </span>
      </span>
    </p>
  )

  const toggleRecordFields = () => {
    clearMessages()
    setRecordOpen(!recordOpen)
    if (recordOpen) return
    // 下の方で開いても、「記録する」まで見えるところへ送る
    requestAnimationFrame(() =>
      recordFieldsRef.current?.scrollIntoView?.({ block: 'nearest' }),
    )
  }

  const recordFields = (
    // 上は比べるだけの入力、線から下は記録するための入力
    <div
      ref={recordFieldsRef}
      className={`border-t border-[var(--rm-border-subtle)] ${isSplit ? 'space-y-3 pt-4' : 'scroll-mb-36 space-y-2 pt-2'}`}
    >
      <h3 className={isSplit ? 'text-base font-bold' : 'sr-only'}>
        この値段を記録
      </h3>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:gap-x-3">
        <div className="min-w-0 max-lg:space-y-0.5 lg:space-y-1">
          <label
            htmlFor={recordStoreId}
            className="block text-sm text-[var(--rm-text-secondary)]"
          >
            店
          </label>
          <StoreField
            id={recordStoreId}
            value={recordStore}
            onChange={setRecordStoreChoice}
            listInFlow={!isSplit}
            className={fieldClass}
          />
        </div>
        <label className="min-w-0 max-lg:space-y-0.5 lg:space-y-1">
          <span className="block text-sm text-[var(--rm-text-secondary)]">
            日付
          </span>
          <DateInput
            wrapClassName="px-2.5"
            value={recordedAt}
            onChange={(e) =>
              setRecordedAtChoice(
                e.target.value === today ? null : e.target.value,
              )
            }
          />
        </label>
      </div>
      <div className="flex items-end gap-2 sm:gap-3">
        <label className="min-w-0 flex-1 max-lg:space-y-0.5 lg:space-y-1">
          <span className="block text-sm text-[var(--rm-text-secondary)]">
            補足（任意）
          </span>
          <input
            type="text"
            className={fieldClass}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <Button
          type="submit"
          disabled={saving || trialValue == null}
          className="shrink-0 max-sm:min-h-10"
        >
          {saving ? '保存中...' : '記録する'}
        </Button>
      </div>
    </div>
  )

  const saveResult = (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {savedMsg && (
        <p role="status" className="text-sm text-[var(--rm-success)]">
          {savedMsg}
        </p>
      )}
    </>
  )

  // スマホで行のすぐ下に開く形
  const compareForm = (
    <form
      onSubmit={(e) => void handleSave(e)}
      onChange={clearMessages}
      className="space-y-2 border-t border-[var(--rm-border-subtle)] px-2.5 pt-2.5 pb-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div role="group" aria-label="店で絞り込む">
        {compareStoreField}
      </div>
      {trialInputs}

      {trialValue != null && (
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          {trialUnitPrice}
          <Button
            type="button"
            variant="secondary"
            aria-expanded={recordOpen}
            onClick={toggleRecordFields}
            className="ml-auto max-sm:min-h-10 max-lg:px-3"
          >
            {recordOpen ? '閉じる' : 'この値段を記録'}
          </Button>
        </div>
      )}
      {recordOpen && recordFields}
      {saveResult}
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
                className={`overflow-hidden transition-colors ${isMobile ? 'rm-card' : 'rounded-lg'} ${
                  isMobile
                    ? ''
                    : isSplit && selected
                      ? // 選択中の色は一覧の側で滑らせる。ドラッグ中だけ行に付ける
                        isReordering
                        ? 'bg-[var(--rm-primary-subtle)]'
                        : 'cursor-pointer'
                      : 'cursor-pointer hover:bg-[var(--rm-surface-muted)]'
                }`}
              >
                <div
                  data-memo-card-summary
                  // iPhone は触れた瞬間に文字を選べるかを決めるので、常に選べなくしておく
                  className={
                    isSplit
                      ? 'py-1 pr-1 pl-3'
                      : 'px-2 pt-1.5 pb-2 select-none [-webkit-touch-callout:none] lg:px-3 lg:py-2.5'
                  }
                >
                  {isMobile ? (
                    <div className="space-y-0.5">
                      <div className="relative flex min-w-0 items-center gap-1">
                        {/* 指で押せる広さを、見た目の幅を変えずに取る */}
                        <span
                          data-memo-grip
                          aria-hidden="true"
                          className="-my-1.5 -ml-2 flex h-11 w-7 shrink-0 touch-none items-center justify-end text-[var(--rm-text-muted)]"
                        >
                          <GripVertical className="h-5 w-5" />
                        </span>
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
                            className="min-w-0 truncate text-left text-base font-bold text-[var(--rm-text-primary)]"
                          >
                            {displayName}
                          </p>
                          {/* 閉じると絞り込みの欄が見えないので、何の単価かを名前の隣に残す */}
                          {!isOpen && compareStore.trim() && (
                            <p className="min-w-0 max-w-[45%] shrink-0 truncate rounded-sm bg-[var(--rm-primary-subtle)] px-1.5 text-xs font-bold text-[var(--rm-primary)]">
                              {compareStore.trim()}
                            </p>
                          )}
                          {activeStats && (
                            <span className="shrink-0 text-xs text-[var(--rm-text-muted)]">
                              {activeStats.valueLabel}
                            </span>
                          )}
                        </div>
                        {/* 品目への操作は名前の行に置く。閉じようとして外さないよう、外すほうを開閉の印から離す */}
                        {isOpen && (
                          <div className="-my-1.5 flex shrink-0">
                            {onRemoveFromMemo && (
                              <IconButton
                                Icon={ListX}
                                label="メモから外す"
                                tone="danger"
                                onClick={onRemoveFromMemo}
                              />
                            )}
                            {onOpenFolder && (
                              <IconButton
                                Icon={Folder}
                                label="フォルダで見る"
                                onClick={onOpenFolder}
                              />
                            )}
                          </div>
                        )}
                        <span
                          data-memo-card-toggle
                          aria-hidden="true"
                          className="-my-1.5 -mr-2 flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center text-[var(--rm-text-muted)]"
                          onClick={handleOpen}
                        >
                          <ChevronRight
                            className={`h-5 w-5 transition-transform ${
                              isOpen ? 'rotate-90' : ''
                            }`}
                          />
                        </span>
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
                          className="@container cursor-pointer pl-6"
                          onClick={handleOpen}
                        >
                          <MemoStatsGrid
                            activeStats={activeStats}
                            showStatDiffs={showStatDiffs}
                            trialValue={trialValue}
                          />
                        </div>
                      ) : (
                        <p className="pl-6 text-sm text-[var(--rm-text-muted)]">
                          {noStatsMessage}
                        </p>
                      )}
                      {isOpen && unitToggle && (
                        <div className="pt-1 pl-6">{unitToggle}</div>
                      )}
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
                        {!isSplit && !isOpen && activeStats && (
                          <div className="flex gap-3 text-xs text-[var(--rm-text-muted)]">
                            <span className="rm-amount">
                              {activeStats.latestDate}
                            </span>
                            <span className="shrink-0">
                              {activeStats.valueLabel}
                            </span>
                            {compareStore.trim() && (
                              <p className="truncate">{compareStore.trim()}</p>
                            )}
                          </div>
                        )}
                      </div>
                      {isSplit ? null : activeStats ? (
                        <MemoStatsGrid
                          activeStats={activeStats}
                          showStatDiffs={showStatDiffs}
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
          <div className="space-y-4">
            <div className="rm-card flex items-center justify-between gap-2 rounded-[var(--rm-radius-panel)] p-3 sm:p-4">
              <h2 className="min-w-0 text-lg font-bold text-[var(--rm-text-primary)] [overflow-wrap:anywhere]">
                {displayName}
              </h2>
              {historyButton}
            </div>
            {/* 左にこれまでの単価、右に入力。横に並ばない幅では縦に積む */}
            <div className="@container">
              <div className="grid gap-4 @2xl:grid-cols-2">
                <PastPrices
                  stats={compareOk ? activeStats : null}
                  trialValue={trialValue}
                  emptyText={
                    records.length > 0
                      ? `「${unitLabel(unit)}」の記録はまだありません`
                      : 'まだ記録がありません'
                  }
                  unitToggle={unitToggle}
                  storeFilter={
                    // 店が1つだけなら、絞っても変わらない
                    compareStoreCandidates.length > 1 && (
                      <div role="group" aria-label="店で絞り込む">
                        {compareStoreField}
                      </div>
                    )
                  }
                />
                <form
                  onSubmit={(e) => void handleSave(e)}
                  onChange={clearMessages}
                  className="rm-card min-w-0 space-y-4 rounded-[var(--rm-radius-panel)] p-4 xl:p-5"
                >
                  <h3 className="flex min-h-8 items-center font-bold">
                    見つけた値段
                  </h3>
                  {trialInputs}
                  {/* 出たときに下の欄が動かないよう、場所は空けておく */}
                  <div className="min-h-7">{trialUnitPrice}</div>
                  {recordFields}
                  {saveResult}
                </form>
              </div>
            </div>
            {activeStats && (
              <MemoTrend
                // 単位を変えたら、グラフの単位と選択も最初から始める
                key={activeStats.unit}
                folderId={folderId}
                records={statsRecords.filter(
                  (r) => r.unit === activeStats.unit,
                )}
              />
            )}
          </div>,
          detailContainer,
        )}
    </li>
  )
}

/** スマホでは幅いっぱいに散らさず、3つを左から詰めて並べる */
const MOBILE_MEMO_STATS_CLASS =
  'flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 @2xs:gap-x-3 @xs:gap-x-4'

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
  const diffFrom = (value: number) =>
    showStatDiffs && trialValue != null ? diffVs(trialValue, value) : undefined
  return (
    <div
      className={
        desktop
          ? 'grid w-36 shrink-0 grid-cols-2 gap-x-2 text-right xl:w-60 xl:grid-cols-3'
          : MOBILE_MEMO_STATS_CLASS
      }
    >
      <StatCell
        label="平均"
        value={activeStats.avg}
        desktop={desktop}
        trialDiff={diffFrom(activeStats.avg)}
      />
      <StatCell
        label="最安"
        value={activeStats.min}
        highlightMin={!showStatDiffs}
        desktop={desktop}
        trialDiff={diffFrom(activeStats.min)}
      />
      <StatCell
        label="直近"
        value={activeStats.latest}
        desktop={desktop}
        className={desktop ? 'hidden xl:block' : ''}
        trialDiff={diffFrom(activeStats.latest)}
      />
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

  const statMainClass = `text-base font-bold tabular-nums leading-tight ${highlightMin ? 'text-[var(--rm-success)]' : 'text-[var(--rm-text-primary)]'}`

  if (!desktop) {
    return (
      // 幅をそろえ、どの品目でも最安と直近が同じ位置に並ぶようにする
      <div className="min-w-20 max-w-full @2xs:min-w-[5.5rem]">
        <p className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-xs text-[var(--rm-text-muted)]">
            {displayLabel}
          </span>
          <span
            className={
              comparing
                ? 'rm-amount text-xs text-[var(--rm-text-muted)]'
                : `rm-amount ${statMainClass}`
            }
          >
            {formatYen(value, 1)}
          </span>
        </p>
        {comparing && diffLabel && (
          <p
            className={`font-bold ${diffColorClass(trialDiff)} ${comparisonDiffFontClass(diffLabel, desktop)}`}
          >
            {diffLabel}
          </p>
        )}
      </div>
    )
  }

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

function diffColorClass(diff: number) {
  if (isSameComparisonDiff(diff)) return 'text-[var(--rm-text-muted)]'
  return diff < -0.005 ? 'text-[var(--rm-success)]' : 'text-[var(--rm-warning)]'
}
