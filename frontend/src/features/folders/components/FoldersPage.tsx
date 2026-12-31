import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  ArrowLeft,
  ArrowUpDown,
  ChartLine,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/Modal'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { IconButton } from '@/components/ui/IconButton'
import { LoadError } from '@/components/ui/LoadError'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { SelectableList } from '@/components/ui/SelectableList'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { matchesSearchQuery } from '@/lib/kanaSearch'
import {
  createRecord,
  deleteRecord,
  listAllRecords,
  listRecords,
  updateRecord,
} from '@/features/records/api/recordsApi'
import { RecordForm } from '@/features/records/components/RecordForm'
import {
  emptyRecordForm,
  recordToCopyFormState,
  recordToFormState,
  type RecordFormState,
} from '@/features/records/components/recordFormUtils'
import type { PriceRecord } from '@/features/records/types'
import { formatYen, unitsByUse } from '@/features/records/utils/unitPrice'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import type { PriceMemoTable } from '@/lib/externalSync'
import { getResumeSyncGeneration } from '@/lib/resumeSync'
import { useResumeCatalogRefresh } from '@/hooks/useResumeCatalogRefresh'
import { useExternalCatalogRefresh } from '@/hooks/useExternalCatalogRefresh'
import { isMissingTargetError } from '@/lib/appError'
import { useBackToClose } from '@/hooks/useBackToClose'
import { scrollToRecord } from '@/lib/scrollToRecord'
import { toUserMessage } from '@/lib/userError'
import {
  getCatalogRevisions,
  subscribeCatalogRevisions,
} from '@/lib/catalogSync'
import {
  createStore,
  deleteStore,
  getStoresCached,
  getStoresCacheEpoch,
  peekStoresCache,
  removeFromStoresCache,
  renameStore,
  setStoresCache,
  upsertStoresCache,
} from '@/features/stores/api/storesApi'
import { subscribeStoresCacheRefresh } from '@/features/stores/api/storesCache'
import type { PriceStore } from '@/features/stores/types'
import { useFolders } from '../hooks/useFolders'
import { CatalogListRow } from './CatalogListRow'
import { CatalogNameDialog, type CatalogNameTarget } from './CatalogNameDialog'
import { defaultBasis } from '@/features/memo/utils/stats'
import { CatalogRecordRow } from './CatalogRecordRow'
import { folderSearchText, folderSortKey } from '../utils/folderName'
import {
  INSIGHT_TABLE_CLASS,
  PriceSummaryTable,
} from '@/features/trends/components/PriceSummaryTable'
import {
  priceBasisLabel,
  summarizeByFolder,
} from '@/features/trends/utils/aggregate'
import { ScrollToTopButton } from '@/components/ScrollToTopButton'
import type { FolderDetailRequest } from '../folderDetailRequest'

const loadFolderTrendPanel = () =>
  import('@/features/trends/components/FolderTrendPanel').then((m) => ({
    default: m.FolderTrendPanel,
  }))
const LazyFolderTrendPanel = lazy(loadFolderTrendPanel)
type TrendPanelComponent = Awaited<
  ReturnType<typeof loadFolderTrendPanel>
>['default']

type CatalogView = 'folder' | 'store'
type CatalogSort = 'added' | 'name'

const VIEW_OPTIONS = [
  { value: 'folder', label: '品目' },
  { value: 'store', label: '店' },
] as const

const SORT_LABELS: Record<CatalogSort, string> = {
  added: '新しい順',
  name: '名前順',
}

const cardClass =
  'rm-card min-w-0 rounded-[var(--rm-radius-panel)] px-3 py-2 sm:p-4'

const nameCollator = new Intl.Collator('ja', {
  numeric: true,
  sensitivity: 'base',
})

/** 開閉の動きの長さ。下の duration-300 とそろえる */
const INSIGHT_MS = 300

function storeItemKeyOf(item: { folderId: string; unit: string }) {
  return JSON.stringify([item.folderId, item.unit])
}

function sortRecordsByDateDesc(rows: PriceRecord[]) {
  return [...rows].sort((a, b) => {
    const byDate = b.recorded_at.localeCompare(a.recorded_at)
    if (byDate !== 0) return byDate
    return b.created_at.localeCompare(a.created_at)
  })
}

export function FoldersPage({
  active = true,
  folderDetailRequest = null,
  onFolderDetailRequestHandled,
  onBackToMemo,
}: {
  active?: boolean
  folderDetailRequest?: FolderDetailRequest | null
  onFolderDetailRequestHandled?: (requestId: number) => void
  /** 買い物メモから開いた詳細で「戻る」を押したとき */
  onBackToMemo?: () => void
}) {
  const {
    folders,
    isLoading,
    isMutating,
    error,
    create,
    rename,
    remove,
    refresh: refreshFolders,
  } = useFolders()
  const isLargeScreen = useMediaQuery('(min-width: 1024px)')
  const [openFolderId, setOpenFolderId] = useState<string | null>(null)
  const [openStoreId, setOpenStoreId] = useState<string | null>(null)
  const [openedFromMemo, setOpenedFromMemo] = useState(false)
  /** スマホで詳細から戻ったときの、一覧の位置 */
  const listScrollRef = useRef(0)
  /** 全件の取得より先にフォルダを開いたときの、そのフォルダだけの取得 */
  const [folderLoad, setFolderLoad] = useState<{
    folderId: string
    requestId: number
  } | null>(null)
  const [folderLoadFailedId, setFolderLoadFailedId] = useState<string | null>(
    null,
  )
  const [recordsByFolder, setRecordsByFolder] = useState<
    Record<string, PriceRecord[]>
  >({})
  const [recordsError, setRecordsError] = useState<string | null>(null)
  const [nameTarget, setNameTarget] = useState<CatalogNameTarget | null>(null)
  const [editingRecord, setEditingRecord] = useState<PriceRecord | null>(null)
  const [deletingRecord, setDeletingRecord] = useState<PriceRecord | null>(null)
  const [deletingRecordBusy, setDeletingRecordBusy] = useState(false)
  const [addingFolderId, setAddingFolderId] = useState<string | null>(null)
  const [addRecordInitial, setAddRecordInitial] =
    useState<RecordFormState | null>(null)
  const [addingForStore, setAddingForStore] = useState<PriceStore | null>(null)
  const [storeAddFolderId, setStoreAddFolderId] = useState('')
  const [addingBusy, setAddingBusy] = useState(false)
  const [editingBusy, setEditingBusy] = useState(false)
  const allRecordsRequestRef = useRef(0)
  const folderListRecordsRequestRef = useRef(0)
  const [catalogQuery, setCatalogQuery] = useState('')
  const [catalogView, setCatalogView] = useState<CatalogView>('folder')
  const [catalogSort, setCatalogSort] = useState<CatalogSort>('added')
  const [stores, setStores] = useState<PriceStore[]>(
    () => peekStoresCache() ?? [],
  )
  const [storesLoading, setStoresLoading] = useState(
    () => peekStoresCache() == null,
  )
  const [storesError, setStoresError] = useState<string | null>(null)
  const [deleteConfirmStoreId, setDeleteConfirmStoreId] = useState<
    string | null
  >(null)
  const [deleteConfirmStoreBusy, setDeleteConfirmStoreBusy] = useState(false)
  /**
   * 記録のほかに、品目では推移と店別の単価、店では品目別の単価を出すか。
   * 普段は記録だけを中央に寄せて見せる。品目や店を移っても保つ
   */
  const [insightOpen, setInsightOpen] = useState(false)
  /** 閉じる動きが終わるまで、中身を残しておく */
  const [insightClosing, setInsightClosing] = useState(false)
  useEffect(() => {
    if (!insightClosing) return
    const timer = setTimeout(() => setInsightClosing(false), INSIGHT_MS)
    return () => clearTimeout(timer)
  }, [insightClosing])
  /** グラフの点と記録の行で共有する選択 */
  const [focusedRecordId, setFocusedRecordId] = useState<string | null>(null)
  const recordListRef = useRef<HTMLUListElement>(null)
  /** 追加・変更した直後の記録。グラフと一覧の両方で見せる */
  const [changedRecord, setChangedRecord] = useState<PriceRecord | null>(null)
  /** 店の詳細で、記録を1品目に絞るときのキー（品目と単位） */
  const [storeItemKey, setStoreItemKey] = useState<string | null>(null)
  const [allRecords, setAllRecords] = useState<PriceRecord[]>([])
  const [allRecordsLoaded, setAllRecordsLoaded] = useState(false)
  const [allRecordsLoading, setAllRecordsLoading] = useState(true)
  const [deleteConfirmFolderId, setDeleteConfirmFolderId] = useState<
    string | null
  >(null)
  const [deleteConfirmBusy, setDeleteConfirmBusy] = useState(false)

  const addingFolder = folders.find((f) => f.id === addingFolderId) ?? null
  const deleteConfirmFolder =
    folders.find((f) => f.id === deleteConfirmFolderId) ?? null
  const deleteConfirmStore =
    stores.find((s) => s.id === deleteConfirmStoreId) ?? null
  const editingRecordFolder =
    editingRecord != null
      ? (folders.find((f) => f.id === editingRecord.folder_id) ?? null)
      : null
  const folderOptions = useMemo(
    () =>
      folders.map((f) => ({
        id: f.id,
        label: f.name,
      })),
    [folders],
  )

  const catalogQueryTrimmed = catalogQuery.trim()

  const visibleFolders = useMemo(() => {
    const q = catalogQueryTrimmed
    const filtered = q
      ? folders.filter((f) => {
          return matchesSearchQuery(folderSearchText(f.name, f.reading), q)
        })
      : folders
    const rows = [...filtered]
    if (catalogSort === 'name') {
      rows.sort((a, b) =>
        nameCollator.compare(
          folderSortKey(a.name, a.reading),
          folderSortKey(b.name, b.reading),
        ),
      )
    } else {
      rows.sort((a, b) => {
        const byCreated = b.created_at.localeCompare(a.created_at)
        if (byCreated !== 0) return byCreated
        return b.id.localeCompare(a.id)
      })
    }
    return rows
  }, [catalogQueryTrimmed, catalogSort, folders])

  const visibleStores = useMemo(() => {
    const q = catalogQueryTrimmed
    const filtered = q
      ? stores.filter((s) => matchesSearchQuery(s.name, q))
      : stores
    const rows = [...filtered]
    if (catalogSort === 'name') {
      rows.sort((a, b) => nameCollator.compare(a.name, b.name))
    } else {
      rows.sort((a, b) => {
        const byCreated = b.created_at.localeCompare(a.created_at)
        if (byCreated !== 0) return byCreated
        return b.id.localeCompare(a.id)
      })
    }
    return rows
  }, [catalogQueryTrimmed, catalogSort, stores])

  const refreshStores = useCallback(
    async (options?: { force?: boolean }): Promise<PriceStore[] | null> => {
      const epoch = getStoresCacheEpoch()
      setStoresError(null)
      try {
        const list = await getStoresCached({ force: options?.force })
        if (epoch !== getStoresCacheEpoch()) return null
        if (list == null) return null
        setStoresCache(list, epoch)
        setStores(list)
        return list
      } catch (err) {
        if (epoch !== getStoresCacheEpoch()) return null
        setStoresError(toUserMessage(err, '店の読み込みに失敗しました。'))
        return null
      } finally {
        if (epoch === getStoresCacheEpoch()) setStoresLoading(false)
      }
    },
    [],
  )

  const applyAllRecordsSnapshot = useCallback((records: PriceRecord[]) => {
    folderListRecordsRequestRef.current += 1
    setAllRecords(records)
    setAllRecordsLoaded(true)
    setRecordsByFolder({})
    setFolderLoadFailedId(null)
  }, [])

  const refreshAllRecords = useCallback(async () => {
    const requestId = ++allRecordsRequestRef.current
    const resumeGeneration = getResumeSyncGeneration()
    const { folders: foldersRevAtStart, records: recordsRevAtStart } =
      getCatalogRevisions()
    const userIdAtStart = getCurrentAuthUserId()
    setAllRecordsLoading(true)
    try {
      const records = await listAllRecords()
      if (
        requestId !== allRecordsRequestRef.current ||
        resumeGeneration !== getResumeSyncGeneration() ||
        getCatalogRevisions().folders !== foldersRevAtStart ||
        getCatalogRevisions().records !== recordsRevAtStart ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      applyAllRecordsSnapshot(records)
    } catch {
      /* optional */
    } finally {
      if (requestId === allRecordsRequestRef.current) {
        setAllRecordsLoading(false)
      }
    }
  }, [applyAllRecordsSnapshot])

  useEffect(() => {
    let cancelled = false
    const frame = requestAnimationFrame(() => {
      void (async () => {
        await Promise.all([refreshStores(), refreshAllRecords()])
        if (cancelled) return
      })()
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [refreshAllRecords, refreshStores])

  const storeRevSeen = useRef(getCatalogRevisions().stores)
  useEffect(
    () =>
      subscribeCatalogRevisions((revisions) => {
        if (revisions.stores === storeRevSeen.current) return
        storeRevSeen.current = revisions.stores
        const current = peekStoresCache()
        if (current) setStores(current)
      }),
    [],
  )

  useEffect(
    () =>
      subscribeStoresCacheRefresh((current) => {
        if (current == null) return
        setStores(current)
        setStoresError(null)
        setStoresLoading(false)
      }),
    [],
  )

  const catalogRevSeen = useRef<ReturnType<typeof getCatalogRevisions> | null>(
    null,
  )
  const resumeRefreshGenerationRef = useRef(0)

  const invalidateResumeLoads = useCallback(() => {
    resumeRefreshGenerationRef.current += 1
    allRecordsRequestRef.current += 1
    folderListRecordsRequestRef.current += 1
  }, [])

  const refreshFromServerResume = useCallback(async () => {
    const generation = resumeRefreshGenerationRef.current
    const requestId = ++allRecordsRequestRef.current
    const { folders: foldersRevAtStart, records: recordsRevAtStart } =
      getCatalogRevisions()
    const userIdAtStart = getCurrentAuthUserId()
    if (!userIdAtStart) return

    await refreshFolders({ silent: true })

    try {
      const records = await listAllRecords()
      if (
        requestId !== allRecordsRequestRef.current ||
        resumeRefreshGenerationRef.current !== generation ||
        getCatalogRevisions().folders !== foldersRevAtStart ||
        getCatalogRevisions().records !== recordsRevAtStart ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      applyAllRecordsSnapshot(records)
    } catch {
      /* keep existing records */
    } finally {
      if (
        requestId === allRecordsRequestRef.current &&
        resumeRefreshGenerationRef.current === generation &&
        getCurrentAuthUserId() === userIdAtStart
      ) {
        setAllRecordsLoading(false)
      }
    }

    const storesEpoch = getStoresCacheEpoch()
    try {
      const list = await getStoresCached({ force: true })
      if (
        resumeRefreshGenerationRef.current !== generation ||
        getCurrentAuthUserId() !== userIdAtStart ||
        storesEpoch !== getStoresCacheEpoch()
      ) {
        return
      }
      if (list == null) return
      setStoresCache(list, storesEpoch)
      setStores(list)
    } catch {
      /* keep existing stores */
    }
  }, [applyAllRecordsSnapshot, refreshFolders])

  useResumeCatalogRefresh({
    active,
    onResumeSignal: invalidateResumeLoads,
    onRefresh: refreshFromServerResume,
  })

  const refreshFromRealtime = useCallback(
    async (tables: ReadonlySet<PriceMemoTable>) => {
      const refreshes: Promise<unknown>[] = []
      if (tables.has('price_folders')) {
        refreshes.push(refreshFolders({ silent: true }))
        refreshes.push(refreshAllRecords())
      } else if (tables.has('price_records')) {
        refreshes.push(refreshAllRecords())
      }
      await Promise.all(refreshes)
    },
    [refreshAllRecords, refreshFolders],
  )

  useExternalCatalogRefresh({
    active,
    tables: ['price_folders', 'price_records'],
    onSignal: invalidateResumeLoads,
    onRefresh: refreshFromRealtime,
  })

  useEffect(() => {
    if (!active) return
    const cur = getCatalogRevisions()
    if (catalogRevSeen.current == null) {
      catalogRevSeen.current = cur
      return
    }
    const prev = catalogRevSeen.current
    catalogRevSeen.current = cur
    if (cur.folders !== prev.folders) {
      void refreshFolders({ silent: true })
    }
    if (cur.records !== prev.records) {
      folderListRecordsRequestRef.current += 1
      setRecordsByFolder({})
      void refreshAllRecords()
    }
  }, [active, refreshAllRecords, refreshFolders])

  const recordCountByFolder = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const r of allRecords)
      counts[r.folder_id] = (counts[r.folder_id] ?? 0) + 1
    return counts
  }, [allRecords])

  const recordCountByStore = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const r of allRecords) {
      counts[r.store_name] = (counts[r.store_name] ?? 0) + 1
    }
    return counts
  }, [allRecords])

  /** 件数がまだ分からないときは null（0件と見分ける） */
  const getRecordCount = (folderId: string) =>
    recordsByFolder[folderId]?.length ??
    (allRecordsLoaded ? (recordCountByFolder[folderId] ?? 0) : null)

  const getStoreRecordCount = (storeName: string) =>
    allRecordsLoaded ? (recordCountByStore[storeName] ?? 0) : null

  const getFolderRecords = (folderId: string) =>
    recordsByFolder[folderId] ??
    (allRecordsLoaded
      ? sortRecordsByDateDesc(
          allRecords.filter((r) => r.folder_id === folderId),
        )
      : undefined)

  const preferredUnitsOf = (folderId: string) =>
    unitsByUse(getFolderRecords(folderId) ?? [])

  const finalizeStoreRemoved = (storeId: string, epoch?: number) => {
    if (openStoreId === storeId) setOpenStoreId(null)
    removeFromStoresCache(storeId, epoch)
  }

  const saveStoreName = async (storeId: string | null, name: string) => {
    const epoch = getStoresCacheEpoch()
    if (storeId == null) {
      const created = await createStore(name)
      if (epoch !== getStoresCacheEpoch()) return
      upsertStoresCache(created, epoch)
      openStoreDetail(created.id)
      return
    }
    const previousName = stores.find((s) => s.id === storeId)?.name
    try {
      const updated = await renameStore(storeId, name)
      if (epoch !== getStoresCacheEpoch()) return
      upsertStoresCache(updated, epoch)
      if (previousName && previousName !== updated.name) {
        const renameIn = (rows: PriceRecord[]) =>
          rows.map((r) =>
            r.store_name === previousName
              ? { ...r, store_name: updated.name }
              : r,
          )
        setAllRecords(renameIn)
        setRecordsByFolder((prev) =>
          Object.fromEntries(
            Object.entries(prev).map(([id, rows]) => [id, renameIn(rows)]),
          ),
        )
      }
    } catch (err) {
      if (isMissingTargetError(err)) void refreshStores()
      throw err
    }
  }

  const saveFolderName = async (
    folderId: string | null,
    name: string,
    reading: string,
  ) => {
    if (folderId != null) {
      await rename(folderId, name, reading)
      return
    }
    const created = await create(name)
    void openFolderDetail(created.id)
    if (!reading.trim()) return
    try {
      await rename(created.id, name, reading)
    } catch {
      // フォルダはできているので、読み仮名の失敗は一覧のエラー表示に任せる
    }
  }

  const saveName = async (name: string, reading: string) => {
    if (!nameTarget) return
    if (nameTarget.kind === 'folder') {
      await saveFolderName(nameTarget.id, name, reading)
    } else {
      await saveStoreName(nameTarget.id, name)
    }
    reloadIfSnapshotMissing()
    setNameTarget(null)
  }

  const confirmDeleteStore = async () => {
    if (!deleteConfirmStoreId) return
    const epoch = getStoresCacheEpoch()
    const storeId = deleteConfirmStoreId
    setDeleteConfirmStoreBusy(true)
    setStoresError(null)
    try {
      await deleteStore(storeId)
      if (epoch !== getStoresCacheEpoch()) return
      finalizeStoreRemoved(storeId, epoch)
    } catch (err) {
      if (isMissingTargetError(err)) {
        const refreshedStores = await refreshStores({ force: true })
        if (
          refreshedStores &&
          epoch === getStoresCacheEpoch() &&
          !refreshedStores.some((store) => store.id === storeId)
        ) {
          finalizeStoreRemoved(storeId, epoch)
        }
      }
      if (epoch === getStoresCacheEpoch()) {
        setStoresError(toUserMessage(err, '店の削除に失敗しました。'))
      }
    } finally {
      setDeleteConfirmStoreBusy(false)
      setDeleteConfirmStoreId(null)
    }
  }

  const openStoreDetail = (storeId: string) => {
    listScrollRef.current = window.scrollY
    setOpenedFromMemo(false)
    setOpenFolderId(null)
    setOpenStoreId(storeId)
    setStoreItemKey(null)
    setRecordsError(null)
    setCatalogView('store')
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }

  const closeCatalogDetail = () => {
    setOpenFolderId(null)
    setOpenStoreId(null)
    setRecordsError(null)
  }

  const closeAddingRecord = useCallback(() => {
    setAddingFolderId(null)
    setAddRecordInitial(null)
  }, [])

  const closeAddingForStore = useCallback(() => {
    setAddingForStore(null)
    setStoreAddFolderId('')
  }, [])

  const closeEditingRecord = useCallback(() => setEditingRecord(null), [])
  const closeNameDialog = useCallback(() => setNameTarget(null), [])

  const loadFolderRecords = useCallback(async (folderId: string) => {
    const requestId = ++folderListRecordsRequestRef.current
    const resumeGeneration = getResumeSyncGeneration()
    const { folders: foldersRevAtStart, records: recordsRevAtStart } =
      getCatalogRevisions()
    const userIdAtStart = getCurrentAuthUserId()
    try {
      setFolderLoad({ folderId, requestId })
      setFolderLoadFailedId(null)
      const records = await listRecords(folderId)
      if (
        requestId !== folderListRecordsRequestRef.current ||
        resumeGeneration !== getResumeSyncGeneration() ||
        getCatalogRevisions().folders !== foldersRevAtStart ||
        getCatalogRevisions().records !== recordsRevAtStart ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      setRecordsByFolder((prev) => ({ ...prev, [folderId]: records }))
    } catch {
      if (
        requestId !== folderListRecordsRequestRef.current ||
        getCatalogRevisions().folders !== foldersRevAtStart ||
        getCatalogRevisions().records !== recordsRevAtStart ||
        getCurrentAuthUserId() !== userIdAtStart
      ) {
        return
      }
      setFolderLoadFailedId(folderId)
    } finally {
      setFolderLoad((current) =>
        current?.requestId === requestId ? null : current,
      )
    }
  }, [])

  const openFolderDetail = useCallback(
    async (folderId: string, fromMemo = false) => {
      listScrollRef.current = fromMemo ? 0 : window.scrollY
      setOpenedFromMemo(fromMemo)
      setOpenStoreId(null)
      setOpenFolderId(folderId)
      setRecordsError(null)
      setFolderLoadFailedId(null)
      setCatalogView('folder')
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
      if (recordsByFolder[folderId] || allRecordsLoaded) return
      await loadFolderRecords(folderId)
    },
    [allRecordsLoaded, loadFolderRecords, recordsByFolder],
  )

  const handledFolderDetailRequestId = useRef<number | null>(null)
  useEffect(() => {
    if (!active || folderDetailRequest == null || isLoading) return
    const target = folders.find(
      (folder) => folder.id === folderDetailRequest.folderId,
    )
    if (!target) return
    if (handledFolderDetailRequestId.current === folderDetailRequest.id) return
    handledFolderDetailRequestId.current = folderDetailRequest.id
    void openFolderDetail(target.id, true)
    onFolderDetailRequestHandled?.(folderDetailRequest.id)
  }, [
    active,
    folderDetailRequest,
    folders,
    isLoading,
    onFolderDetailRequestHandled,
    openFolderDetail,
  ])

  /** 全件が未取得で、そのフォルダも未取得のときは、件数を推測せず何もしない */
  const patchFolderRecords = useCallback(
    (folderId: string, updater: (rows: PriceRecord[]) => PriceRecord[]) => {
      setRecordsByFolder((prev) => {
        const rows = prev[folderId]
        if (!rows) return prev
        return { ...prev, [folderId]: sortRecordsByDateDesc(updater(rows)) }
      })
    },
    [],
  )

  /** 最初の全件取得中に記録を変えると、その応答は古いので捨てられる。取り直す */
  const reloadIfSnapshotMissing = () => {
    if (!allRecordsLoaded) void refreshAllRecords()
  }

  const handleCopyRecord = (record: PriceRecord) => {
    setAddRecordInitial(recordToCopyFormState(record))
    setAddingFolderId(record.folder_id)
  }

  const finalizeFolderRemoved = (folderId: string) => {
    if (openFolderId === folderId) setOpenFolderId(null)
    setAllRecords((prev) => prev.filter((r) => r.folder_id !== folderId))
    setRecordsByFolder((prev) => {
      const next = { ...prev }
      delete next[folderId]
      return next
    })
  }

  const confirmDeleteFolder = async () => {
    if (!deleteConfirmFolderId) return
    const folderId = deleteConfirmFolderId
    setDeleteConfirmBusy(true)
    try {
      await remove(folderId)
      finalizeFolderRemoved(folderId)
      reloadIfSnapshotMissing()
    } catch (err) {
      if (isMissingTargetError(err)) {
        finalizeFolderRemoved(folderId)
      }
    } finally {
      setDeleteConfirmBusy(false)
      setDeleteConfirmFolderId(null)
    }
  }

  const requestDeleteRecord = async (record: PriceRecord) => {
    const removeLocally = () => {
      patchFolderRecords(record.folder_id, (rows) =>
        rows.filter((r) => r.id !== record.id),
      )
      setAllRecords((prev) => prev.filter((r) => r.id !== record.id))
    }
    setRecordsError(null)
    try {
      await deleteRecord(record.id)
      removeLocally()
      reloadIfSnapshotMissing()
      toast.success('記録を削除しました')
    } catch (err) {
      if (isMissingTargetError(err)) {
        removeLocally()
        void refreshAllRecords()
      }
      setRecordsError(toUserMessage(err, '記録の削除に失敗しました。'))
    }
  }

  const confirmDeleteRecord = async () => {
    if (!deletingRecord) return
    setDeletingRecordBusy(true)
    await requestDeleteRecord(deletingRecord)
    setDeletingRecordBusy(false)
    setDeletingRecord(null)
  }

  const isFolderView = catalogView === 'folder'
  // PCは右側が空にならないよう、開いていなければ一覧の先頭を出す
  const detailFolder = isFolderView
    ? (folders.find((f) => f.id === openFolderId) ??
      (isLargeScreen ? (visibleFolders[0] ?? null) : null))
    : null
  const detailStore = isFolderView
    ? null
    : (stores.find((s) => s.id === openStoreId) ??
      (isLargeScreen ? (visibleStores[0] ?? null) : null))
  const detailName = detailFolder?.name ?? detailStore?.name ?? null
  const detailFolderId = detailFolder?.id ?? null

  // 全件取得が失敗・破棄されたあとは、表示中のフォルダだけでも取り直す
  const needsFolderLoad =
    active &&
    detailFolderId != null &&
    !allRecordsLoaded &&
    !allRecordsLoading &&
    folderLoad == null &&
    folderLoadFailedId !== detailFolderId &&
    recordsByFolder[detailFolderId] === undefined
  useEffect(() => {
    if (!needsFolderLoad || detailFolderId == null) return
    const frame = requestAnimationFrame(() => {
      void loadFolderRecords(detailFolderId)
    })
    return () => cancelAnimationFrame(frame)
  }, [detailFolderId, loadFolderRecords, needsFolderLoad])

  const detailRecords = detailFolder
    ? getFolderRecords(detailFolder.id)
    : detailStore && allRecordsLoaded
      ? sortRecordsByDateDesc(
          allRecords.filter((r) => r.store_name === detailStore.name),
        )
      : undefined
  const detailLoadFailed =
    detailRecords === undefined &&
    (detailFolder ? folderLoadFailedId === detailFolder.id : !allRecordsLoading)

  const folderNames = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders],
  )

  const storeItems = useMemo(
    () =>
      detailStore && detailRecords ? summarizeByFolder(detailRecords) : [],
    [detailRecords, detailStore],
  )
  const storeItem =
    storeItems.find((item) => storeItemKeyOf(item) === storeItemKey) ?? null
  const listedRecords = storeItem
    ? detailRecords?.filter(
        (r) => r.folder_id === storeItem.folderId && r.unit === storeItem.unit,
      )
    : detailRecords

  const hasInsight = isLargeScreen && (detailRecords?.length ?? 0) > 0
  const insightExpanded = hasInsight && insightOpen
  const insightMounted = hasInsight && (insightOpen || insightClosing)
  // 押してから読み込むと、広がる動きにグラフが間に合わない。詳細を出したら先に読む。
  // 間に合わなかったときと失敗したときは、lazy の読み込みに任せる
  const [LoadedTrendPanel, setLoadedTrendPanel] =
    useState<TrendPanelComponent | null>(null)
  const FolderTrendPanel = LoadedTrendPanel ?? LazyFolderTrendPanel
  const shouldPreloadTrend = active && hasInsight && detailFolder != null
  useEffect(() => {
    if (!shouldPreloadTrend) return
    let cancelled = false
    loadFolderTrendPanel().then(
      (m) => {
        if (!cancelled) setLoadedTrendPanel(() => m.default)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [shouldPreloadTrend])
  const toggleInsight = () => {
    setInsightOpen(!insightOpen)
    setInsightClosing(insightOpen)
    // 表が隠れたまま絞り込みだけが残らないようにする
    setStoreItemKey(null)
  }

  const focusRecordFromChart = useCallback((recordId: string | null) => {
    setFocusedRecordId(recordId)
    scrollToRecord(recordListRef.current, recordId)
  }, [])

  const showChangedRecord = (record: PriceRecord) => {
    setChangedRecord(record)
    setFocusedRecordId(record.id)
    // 絞り込みで隠れる記録なら、すべて表示に戻す
    const key = storeItemKeyOf({
      folderId: record.folder_id,
      unit: record.unit,
    })
    if (key !== storeItemKey) setStoreItemKey(null)
  }
  useEffect(() => {
    if (changedRecord) scrollToRecord(recordListRef.current, changedRecord.id)
  }, [changedRecord])

  const chartSelection = useMemo(
    () => ({ recordId: focusedRecordId, onChange: focusRecordFromChart }),
    [focusRecordFromChart, focusedRecordId],
  )

  const openRename = () => {
    if (detailFolder) {
      setNameTarget({
        kind: 'folder',
        id: detailFolder.id,
        name: detailFolder.name,
        reading: detailFolder.reading ?? '',
      })
    } else if (detailStore) {
      setNameTarget({
        kind: 'store',
        id: detailStore.id,
        name: detailStore.name,
        reading: '',
      })
    }
  }

  const openAddRecord = () => {
    if (detailFolder) {
      setAddRecordInitial(null)
      setAddingFolderId(detailFolder.id)
    } else if (detailStore) {
      setAddingForStore(detailStore)
      setStoreAddFolderId('')
    }
  }

  const noun = isFolderView ? '品目' : '店'
  const listError = isFolderView ? error : storesError
  const listLoading = isFolderView ? isLoading : storesLoading
  const listLength = isFolderView ? folders.length : stores.length
  const visibleLength = isFolderView
    ? visibleFolders.length
    : visibleStores.length
  const showList = isLargeScreen || detailName == null
  const showDetail = detailName != null

  const isMobileDetail = !isLargeScreen && showDetail
  useBackToClose(
    active && isMobileDetail,
    () => {
      closeCatalogDetail()
      if (openedFromMemo) onBackToMemo?.()
    },
    { behind: true },
  )
  const wasMobileDetailRef = useRef(false)
  useLayoutEffect(() => {
    if (wasMobileDetailRef.current && !isMobileDetail && active) {
      window.scrollTo(0, listScrollRef.current)
    }
    wasMobileDetailRef.current = isMobileDetail
  }, [active, isMobileDetail])

  const addCatalogButton = (
    <Button
      onClick={() =>
        setNameTarget({
          kind: catalogView,
          id: null,
          name: '',
          reading: '',
        })
      }
      disabled={isMutating}
      className="max-lg:px-4"
    >
      {/* 長いほうの幅を常に取り、品目と店を切り替えてもボタンの幅を変えない */}
      <span className="grid">
        {VIEW_OPTIONS.map(({ value, label }) => (
          <span
            key={value}
            className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-2 ${
              value === catalogView ? '' : 'invisible'
            }`}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {label}を追加
          </span>
        ))}
      </span>
    </Button>
  )

  const viewSwitch = (
    <SegmentedControl
      label="一覧の切り替え"
      options={VIEW_OPTIONS}
      value={catalogView}
      onChange={(view) => {
        setCatalogView(view)
        setCatalogQuery('')
        setRecordsError(null)
      }}
    />
  )

  const listSection = (
    <section
      aria-label={`${noun}の一覧`}
      className="rm-card flex min-h-0 min-w-0 flex-col rounded-[var(--rm-radius-panel)] gap-2 p-2 lg:gap-3 lg:p-4"
    >
      {isLargeScreen ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">フォルダ</h2>
            {addCatalogButton}
          </div>
          {viewSwitch}
        </>
      ) : (
        // 画面の名前は下のタブで分かるので、切り替えと追加を1段にまとめる
        <div className="flex items-center gap-2">
          <h2 className="sr-only">フォルダ</h2>
          <div className="min-w-0 flex-1">{viewSwitch}</div>
          {addCatalogButton}
        </div>
      )}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rm-text-muted)]"
          />
          <input
            type="search"
            aria-label={`${noun}を検索`}
            value={catalogQuery}
            onChange={(e) => setCatalogQuery(e.target.value)}
            placeholder={isFolderView ? '品目名で検索' : '店名で検索'}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            className="rm-field w-full py-2 pl-8 pr-2 text-sm"
          />
        </div>
        <button
          type="button"
          aria-label={`並び順: ${SORT_LABELS[catalogSort]}`}
          title="押すたびに、新しい順と名前順が切り替わります"
          onClick={() =>
            setCatalogSort((sort) => (sort === 'added' ? 'name' : 'added'))
          }
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 text-sm font-bold text-[var(--rm-text-secondary)] transition-colors hover:bg-[var(--rm-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
        >
          <ArrowUpDown aria-hidden="true" className="h-4 w-4" />
          {/* 長いほうの幅を常に取り、切り替えても検索欄の幅を変えない */}
          <span className="grid text-left">
            {(['added', 'name'] as const).map((sort) => (
              <span
                key={sort}
                className={`col-start-1 row-start-1 ${
                  sort === catalogSort ? '' : 'invisible'
                }`}
              >
                {SORT_LABELS[sort]}
              </span>
            ))}
          </span>
        </button>
      </div>

      {listError && listLength > 0 && <ErrorMessage>{listError}</ErrorMessage>}

      {listLoading ? (
        <LoadingMessage />
      ) : listLength === 0 && listError ? (
        <LoadError
          onRetry={() =>
            void (isFolderView
              ? refreshFolders()
              : refreshStores({ force: true }))
          }
        />
      ) : listLength === 0 ? (
        isFolderView ? (
          <EmptyState title="まだ品目がありません">
            値段を比べたい品目を追加すると、いつ、どの店で、いくらだったかを記録できます。
          </EmptyState>
        ) : (
          <EmptyState title="まだ店がありません">
            よく行く店を追加しておくと、記録するときに候補から選べます。
          </EmptyState>
        )
      ) : visibleLength === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--rm-text-muted)]">
          一致する{noun}がありません。
        </p>
      ) : (
        <div className="min-h-0 flex-1 rm-scrollbar-stable lg:-ml-2 lg:-mr-4 lg:overflow-y-auto">
          <SelectableList
            // 品目と店を切り替えたときは、別の一覧として始める
            key={catalogView}
            selectedId={
              isLargeScreen
                ? (detailFolder?.id ?? detailStore?.id ?? null)
                : null
            }
            className="space-y-1"
          >
            {isFolderView
              ? visibleFolders.map((folder) => (
                  <CatalogListRow
                    key={folder.id}
                    id={folder.id}
                    name={folder.name}
                    count={getRecordCount(folder.id)}
                    selected={isLargeScreen && detailFolder?.id === folder.id}
                    onOpen={openFolderDetail}
                    onSwipeDelete={
                      isLargeScreen
                        ? undefined
                        : () => setDeleteConfirmFolderId(folder.id)
                    }
                  />
                ))
              : visibleStores.map((store) => (
                  <CatalogListRow
                    key={store.id}
                    id={store.id}
                    name={store.name}
                    count={getStoreRecordCount(store.name)}
                    selected={isLargeScreen && detailStore?.id === store.id}
                    onOpen={openStoreDetail}
                    onSwipeDelete={
                      isLargeScreen
                        ? undefined
                        : () => setDeleteConfirmStoreId(store.id)
                    }
                  />
                ))}
          </SelectableList>
        </div>
      )}
    </section>
  )

  const askDelete = () => {
    if (detailFolder) setDeleteConfirmFolderId(detailFolder.id)
    else if (detailStore) setDeleteConfirmStoreId(detailStore.id)
  }
  const recordCountText = listedRecords && (
    <span className="ml-2 text-sm font-normal text-[var(--rm-text-muted)]">
      {storeItem && `${folderNames.get(storeItem.folderId) ?? ''} `}
      {listedRecords.length}件
    </span>
  )
  const addRecordButton = (
    <Button onClick={openAddRecord} className="max-xl:px-3 max-sm:min-h-10">
      <Plus aria-hidden="true" className="h-4 w-4 lg:max-xl:hidden" />
      記録を追加
    </Button>
  )
  // スマホでは記録の見出しを作らず、件数と追加のボタンを名前と同じ段に置く。
  // 単価の基準が全部同じなら、行ごとに繰り返さず件数の隣に一度だけ出す
  const firstUnit = listedRecords?.[0]?.unit
  const sharedUnit =
    !isLargeScreen && listedRecords?.every((r) => r.unit === firstUnit)
      ? firstUnit
      : undefined

  const detailSection = detailName != null && (
    <section
      aria-label={`${detailName}の記録`}
      className="flex min-h-0 min-w-0 flex-col gap-2 rm-scrollbar-stable lg:-mr-3 lg:gap-4 lg:overflow-y-auto"
    >
      <div
        className={`${cardClass} shrink-0 space-y-3 max-lg:py-1 max-lg:pr-1 max-lg:pl-1`}
      >
        {isLargeScreen ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 text-lg font-bold [overflow-wrap:anywhere]">
              {detailName}
            </h2>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {hasInsight && (
                <Button
                  // 閉じている間はアイコンの色だけで目立たせ、青地は開いている印にする
                  variant={insightOpen ? 'accent' : 'secondary'}
                  aria-expanded={insightOpen}
                  className="max-xl:gap-1 max-xl:px-2"
                  onClick={toggleInsight}
                >
                  <ChartLine
                    aria-hidden="true"
                    className="h-4 w-4 text-[var(--rm-primary)]"
                  />
                  {detailFolder
                    ? insightOpen
                      ? '推移を閉じる'
                      : '推移を見る'
                    : insightOpen
                      ? '品目別を閉じる'
                      : '品目別に見る'}
                </Button>
              )}
              {/* 1280px 未満では、1段に収まるようにアイコンを省く */}
              <Button
                variant="secondary"
                onClick={openRename}
                className="max-xl:px-3"
              >
                <Pencil aria-hidden="true" className="h-4 w-4 max-xl:hidden" />
                名前変更
              </Button>
              <Button
                variant="danger"
                aria-label={`${noun}を削除`}
                className="border border-[var(--rm-danger-border)] py-2"
                onClick={askDelete}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4 max-xl:hidden" />
                削除
              </Button>
              {addRecordButton}
            </div>
          </div>
        ) : (
          <div className="flex items-center">
            <IconButton
              Icon={ArrowLeft}
              label="一覧へ戻る"
              onClick={closeCatalogDetail}
            />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 px-1">
              <h2 className="min-w-0 text-lg leading-snug font-bold [overflow-wrap:anywhere]">
                {detailName}
              </h2>
              {listedRecords && (
                <p className="text-sm text-[var(--rm-text-muted)]">
                  {listedRecords.length}件
                  {sharedUnit && (
                    <span className="ml-2">
                      {priceBasisLabel(sharedUnit, defaultBasis(sharedUnit))}
                    </span>
                  )}
                </p>
              )}
            </div>
            <IconButton
              Icon={Plus}
              label="記録を追加"
              tone="primary"
              onClick={openAddRecord}
            />
            <IconButton Icon={Pencil} label="名前変更" onClick={openRename} />
            <IconButton
              Icon={Trash2}
              label={`${noun}を削除`}
              tone="danger"
              onClick={askDelete}
            />
          </div>
        )}
        {!isLargeScreen && listError && (
          <ErrorMessage>{listError}</ErrorMessage>
        )}
        {recordsError && <ErrorMessage>{recordsError}</ErrorMessage>}
      </div>

      {detailLoadFailed ? (
        <div className={cardClass}>
          <LoadError
            onRetry={() => {
              if (detailFolder) void loadFolderRecords(detailFolder.id)
              else void refreshAllRecords()
            }}
          />
        </div>
      ) : detailRecords === undefined || listedRecords === undefined ? (
        <div className={cardClass}>
          <LoadingMessage>記録を読み込み中...</LoadingMessage>
        </div>
      ) : detailRecords.length === 0 ? (
        <div className={cardClass}>
          <EmptyState title="まだ記録がありません">
            {detailFolder
              ? '店と値段、内容量を記録すると、単価の移り変わりと店による差が分かります。'
              : 'この店で買った品目の値段を記録すると、ここに並びます。'}
          </EmptyState>
        </div>
      ) : (
        // 広い画面では、上にグラフ、左下に表、右下に記録の3枠。閉じている間は
        // グラフの行と表の列を 0fr にしておき、開くときに記録を押しながら広げる
        <div
          className={`grid gap-4 transition-[grid-template-columns,grid-template-rows,min-height] duration-300 ease-out split:flex-1 split:gap-0 ${
            !insightExpanded
              ? 'split:min-h-0 split:grid-cols-[0fr_1fr] split:grid-rows-[0fr_1fr]'
              : detailFolder
                ? 'split:min-h-[32rem] split:grid-cols-[2fr_3fr] split:grid-rows-[1.3fr_1fr]'
                : 'split:min-h-0 split:grid-cols-[1fr_1fr] split:grid-rows-[0fr_1fr]'
          }`}
        >
          {insightMounted && (
            <div
              className={`split:contents [&_section]:transition-opacity [&_section]:duration-300 ${
                insightExpanded
                  ? '[&_section]:starting:opacity-0'
                  : '[&_section]:opacity-0'
              }`}
            >
              {detailFolder ? (
                <Suspense
                  fallback={
                    <div className="split:col-span-2 split:overflow-hidden">
                      <div className={`${cardClass} split:mb-4`}>
                        <LoadingMessage />
                      </div>
                    </div>
                  }
                >
                  <FolderTrendPanel
                    folderId={detailFolder.id}
                    records={detailRecords}
                    selection={chartSelection}
                    revealRecord={changedRecord}
                    layout="folder"
                  />
                </Suspense>
              ) : (
                <div className="split:row-start-2 split:min-h-0 split:overflow-hidden">
                  <PriceSummaryTable
                    title="品目別の単価"
                    nameLabel="品目"
                    hint="品目を選ぶと記録を絞り込みます"
                    rows={storeItems.map((item) => ({
                      key: storeItemKeyOf(item),
                      name: folderNames.get(item.folderId) ?? '—',
                      unitText: priceBasisLabel(item.unit, item.basis),
                      count: item.count,
                      avg: item.avg,
                      min: item.min,
                    }))}
                    selectedKey={storeItem ? storeItemKey : null}
                    onSelect={setStoreItemKey}
                    className={INSIGHT_TABLE_CLASS}
                  />
                </div>
              )}
            </div>
          )}
          <div
            className={`${cardClass} flex min-h-0 flex-col split:col-start-2 split:row-start-2 split:max-h-full split:self-start`}
          >
            {isLargeScreen && (
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-bold">
                  記録
                  {recordCountText}
                </h3>
                {storeItem && (
                  <button
                    type="button"
                    onClick={() => setStoreItemKey(null)}
                    className="rounded-sm text-sm text-[var(--rm-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
                  >
                    すべて表示
                  </button>
                )}
              </div>
            )}
            <ul
              ref={recordListRef}
              className="min-h-0 divide-y divide-[var(--rm-border-subtle)] border-[var(--rm-border-subtle)] max-lg:-my-2 lg:-mx-2 lg:mt-2 lg:border-t rm-scrollbar-stable split:-mr-4 split:overflow-y-auto"
            >
              {listedRecords.map((record) => (
                <CatalogRecordRow
                  key={record.id}
                  record={record}
                  peerLabel={
                    detailFolder
                      ? record.store_name
                      : (folderNames.get(record.folder_id) ?? '—')
                  }
                  focused={
                    insightExpanded &&
                    detailFolder != null &&
                    record.id === focusedRecordId
                  }
                  onHover={
                    insightExpanded && detailFolder
                      ? () => setFocusedRecordId(record.id)
                      : undefined
                  }
                  onCopy={() => handleCopyRecord(record)}
                  onEdit={() => setEditingRecord(record)}
                  onDelete={() => setDeletingRecord(record)}
                  swipeToDelete={!isLargeScreen}
                  hidePriceUnit={sharedUnit != null}
                />
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  )

  return (
    <>
      <ScrollToTopButton />
      <div
        className={
          isLargeScreen
            ? `mx-auto grid h-[calc(100dvh-3rem)] gap-4 transition-[max-width] duration-300 ease-out ${
                insightExpanded ? 'max-w-full' : 'max-w-[70rem]'
              } ${
                showDetail
                  ? 'grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[21rem_minmax(0,1fr)]'
                  : 'grid-cols-1'
              }`
            : ''
        }
      >
        {showList && listSection}
        {detailSection}
      </div>

      {nameTarget && (
        <CatalogNameDialog
          target={nameTarget}
          onClose={closeNameDialog}
          onSave={saveName}
        />
      )}

      <Modal
        title="記録を追加"
        open={addingFolder != null}
        onClose={closeAddingRecord}
      >
        {addingFolder && (
          <RecordForm
            key={`add-${addingFolder.id}-${addRecordInitial ? 'copy' : 'new'}`}
            folderId={addingFolder.id}
            folderName={addingFolder.name}
            mobilePriceBeforeQuantity
            initial={addRecordInitial ?? emptyRecordForm()}
            preferredUnits={preferredUnitsOf(addingFolder.id)}
            autoUnit={addRecordInitial == null}
            busy={addingBusy}
            onCancel={closeAddingRecord}
            onSubmit={async (input) => {
              setAddingBusy(true)
              try {
                const created = await createRecord(input)
                patchFolderRecords(addingFolder.id, (rows) => [
                  ...rows,
                  created,
                ])
                setAllRecords((prev) => [created, ...prev])
                showChangedRecord(created)
                reloadIfSnapshotMissing()
                toast.success('記録を追加しました')
                closeAddingRecord()
              } catch (err) {
                if (isMissingTargetError(err)) {
                  void refreshFolders({ silent: true })
                  void refreshAllRecords()
                }
                throw err
              } finally {
                setAddingBusy(false)
              }
            }}
          />
        )}
      </Modal>

      <Modal
        title="記録を追加"
        open={addingForStore != null}
        onClose={closeAddingForStore}
      >
        {addingForStore && (
          <RecordForm
            key={`store-add-${addingForStore.id}`}
            folderId={storeAddFolderId}
            fixedStoreName={addingForStore.name}
            folderPicker={{
              folders,
              folderId: storeAddFolderId,
              onFolderChange: setStoreAddFolderId,
              onCreateFolder: create,
              foldersBusy: isMutating,
            }}
            initial={{
              ...emptyRecordForm(),
              store_name: addingForStore.name,
            }}
            preferredUnits={preferredUnitsOf(storeAddFolderId)}
            autoUnit
            busy={addingBusy}
            onCancel={closeAddingForStore}
            onSubmit={async (input) => {
              setAddingBusy(true)
              try {
                const created = await createRecord({
                  ...input,
                  store_name: addingForStore.name,
                })
                patchFolderRecords(input.folder_id, (rows) => [
                  ...rows,
                  created,
                ])
                setAllRecords((prev) => [created, ...prev])
                showChangedRecord(created)
                reloadIfSnapshotMissing()
                toast.success('記録を追加しました')
                closeAddingForStore()
              } catch (err) {
                if (isMissingTargetError(err)) {
                  void refreshFolders({ silent: true })
                  void refreshAllRecords()
                }
                throw err
              } finally {
                setAddingBusy(false)
              }
            }}
          />
        )}
      </Modal>

      <Modal
        title="記録を編集"
        open={editingRecord != null}
        onClose={closeEditingRecord}
      >
        {editingRecord && (
          <RecordForm
            key={editingRecord.id}
            mode="edit"
            folderId={editingRecord.folder_id}
            folderName={editingRecordFolder?.name}
            folderOptions={folderOptions}
            initial={recordToFormState(editingRecord)}
            preferredUnits={preferredUnitsOf(editingRecord.folder_id)}
            busy={editingBusy}
            onCancel={closeEditingRecord}
            onDelete={() => {
              // 確認ダイアログと重ならないよう、編集は先に閉じる
              setEditingRecord(null)
              setDeletingRecord(editingRecord)
            }}
            onSubmit={async (input) => {
              setEditingBusy(true)
              try {
                const oldFolderId = editingRecord.folder_id
                const updated = await updateRecord(editingRecord.id, input)
                if (updated.folder_id !== oldFolderId) {
                  patchFolderRecords(oldFolderId, (rows) =>
                    rows.filter((r) => r.id !== updated.id),
                  )
                  patchFolderRecords(updated.folder_id, (rows) => [
                    ...rows,
                    updated,
                  ])
                } else {
                  patchFolderRecords(oldFolderId, (rows) =>
                    rows.map((r) => (r.id === updated.id ? updated : r)),
                  )
                }
                setAllRecords((prev) =>
                  prev.map((r) => (r.id === updated.id ? updated : r)),
                )
                showChangedRecord(updated)
                reloadIfSnapshotMissing()
                toast.success('記録を保存しました')
                setEditingRecord(null)
              } catch (err) {
                if (isMissingTargetError(err)) {
                  void refreshFolders({ silent: true })
                  void refreshAllRecords()
                }
                throw err
              } finally {
                setEditingBusy(false)
              }
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={deletingRecord != null}
        title="記録を削除しますか？"
        message={
          deletingRecord && (
            <p>
              {deletingRecord.recorded_at} {deletingRecord.store_name}{' '}
              {formatYen(deletingRecord.price, 0)}
            </p>
          )
        }
        confirmLabel={deletingRecordBusy ? '削除中...' : '削除する'}
        tone="danger"
        isBusy={deletingRecordBusy}
        onConfirm={() => void confirmDeleteRecord()}
        onCancel={() => setDeletingRecord(null)}
      />

      <ConfirmDialog
        isOpen={deleteConfirmFolder != null}
        title="品目を削除しますか？"
        message={
          deleteConfirmFolder && (
            <p className="[overflow-wrap:anywhere]">
              「{deleteConfirmFolder.name}」と、中の記録
              {getRecordCount(deleteConfirmFolder.id) != null &&
                `${getRecordCount(deleteConfirmFolder.id)}件`}
              をすべて削除します。買い物メモからも外れ、元に戻せません。
            </p>
          )
        }
        confirmLabel={deleteConfirmBusy ? '削除中...' : '削除する'}
        tone="danger"
        isBusy={deleteConfirmBusy}
        onConfirm={() => void confirmDeleteFolder()}
        onCancel={() => setDeleteConfirmFolderId(null)}
      />

      <ConfirmDialog
        isOpen={deleteConfirmStore != null}
        title="店を削除しますか？"
        message={
          deleteConfirmStore && (
            <p className="[overflow-wrap:anywhere]">
              「{deleteConfirmStore.name}
              」を店の一覧と候補から外します。値段の記録は残ります。
            </p>
          )
        }
        confirmLabel={deleteConfirmStoreBusy ? '削除中...' : '削除する'}
        tone="danger"
        isBusy={deleteConfirmStoreBusy}
        onConfirm={() => void confirmDeleteStore()}
        onCancel={() => setDeleteConfirmStoreId(null)}
      />
    </>
  )
}
