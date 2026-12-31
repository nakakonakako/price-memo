import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { ScrollToTopButton } from '@/components/ScrollToTopButton'
import { TrashDragProvider, MemoTrashZone } from '@/components/trash/TrashDragProvider'
import type { DragEndResult } from '@/components/trash/types'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useToday } from '@/hooks/useToday'
import {
  createFolder,
  filterFolders,
  findFolderByName,
  listFolders,
} from '@/features/folders/api/foldersApi'
import type { PriceFolder } from '@/features/folders/types'
import { folderSortKey } from '@/features/folders/utils/folderName'
import { listRecords, listRecordsForFolders } from '@/features/records/api/recordsApi'
import type { PriceRecord } from '@/features/records/types'
import { reorderIds } from '@/lib/listOrder'
import { isMissingTargetError } from '@/lib/appError'
import { toUserMessage } from '@/lib/userError'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import { createVisibleLoadTracker } from '@/lib/visibleLoad'
import {
  getCatalogRevisions,
  subscribeFolderDeleted,
} from '@/lib/catalogSync'
import { ListPlus, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadError } from '@/components/ui/LoadError'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { PageError } from '@/components/ui/PageError'
import { SelectableList } from '@/components/ui/SelectableList'
import { useAuth } from '@/contexts/AuthContext'
import { useResumeCatalogRefresh } from '@/hooks/useResumeCatalogRefresh'
import { useExternalCatalogRefresh } from '@/hooks/useExternalCatalogRefresh'
import {
  addMemoItem,
  listMemoItems,
  removeMemoItem,
  type PriceMemoItem,
} from '../api/memoApi'
import { recordsByFolderId } from '../utils/stats'
import { FolderMemoCard, type RecordStoreCandidate } from './FolderMemoCard'
import {
  MemoMobileReorderLiveRegion,
  MemoMobileReorderProvider,
} from './MemoMobileReorder'
import { useMemoItemReorder } from '../hooks/useMemoItemReorder'
import { useTrashDrag, useTrashDragOptional } from '@/components/trash/TrashDragContext'

const nameCollator = new Intl.Collator('ja', {
  numeric: true,
  sensitivity: 'base',
})

const DELETED_FOLDER_PERSISTENCE_MESSAGE =
  '削除した品目がまだ残っています。ページを再読み込みしてください。'

function preserveCurrentMemoOrder(
  serverItems: PriceMemoItem[],
  currentItems: PriceMemoItem[],
): PriceMemoItem[] {
  const serverByFolderId = new Map(
    serverItems.map((item) => [item.folder_id, item]),
  )
  const currentIds = new Set(currentItems.map((item) => item.folder_id))
  const currentOrder = currentItems
    .map((item) => serverByFolderId.get(item.folder_id))
    .filter((item): item is PriceMemoItem => item != null)
  const newlyAdded = serverItems.filter(
    (item) => !currentIds.has(item.folder_id),
  )
  return [...currentOrder, ...newlyAdded]
}

function hasDeletedFolder(
  folderId: string,
  folderList: PriceFolder[],
  memoList: PriceMemoItem[],
): boolean {
  return (
    folderList.some((folder) => folder.id === folderId) ||
    memoList.some((item) => item.folder_id === folderId)
  )
}

function MemoList({
  selectedId,
  children,
}: {
  selectedId: string | null
  children: ReactNode
}) {
  const dragging = useTrashDragOptional()?.dragging ?? false
  return (
    <SelectableList
      selectedId={selectedId}
      hideHighlight={dragging}
      className="space-y-2 lg:space-y-1"
    >
      {children}
    </SelectableList>
  )
}

export function ShoppingMemoPage({
  active = true,
  onOpenFolder,
}: {
  active?: boolean
  onOpenFolder?: (folderId: string) => void
}) {
  const { session } = useAuth()
  const authUserId = session?.user?.id ?? null
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const today = useToday()
  const [allFolders, setAllFolders] = useState<PriceFolder[]>([])
  const [memoItems, setMemoItems] = useState<PriceMemoItem[]>([])
  const [records, setRecords] = useState<PriceRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newReading, setNewReading] = useState('')
  const [readingExpanded, setReadingExpanded] = useState(false)
  const [mutating, setMutating] = useState(false)
  const [focusFolderId, setFocusFolderId] = useState<string | null>(null)
  const [recordStoreCandidate, setRecordStoreCandidate] =
    useState<RecordStoreCandidate | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  /** PCの右の枠に出す品目。未選択や削除後は先頭を出す */
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [detailContainer, setDetailContainer] = useState<HTMLElement | null>(
    null,
  )
  const cardRefs = useRef(new Map<string, HTMLElement>())
  const loadGenerationRef = useRef(0)
  const visibleLoadRef = useRef(createVisibleLoadTracker())
  const reorderGenerationRef = useRef(0)
  const reorderInFlightRef = useRef(false)
  const skipPreserveMemoOrderRef = useRef(false)
  const [reorderAnnouncement, setReorderAnnouncement] = useState('')
  const catalogRevSeen = useRef<ReturnType<typeof getCatalogRevisions> | null>(
    null,
  )
  const deletedFolderTombstonesRef = useRef(new Set<string>())
  const allFoldersLoadGenerationRef = useRef(0)
  const allFoldersLoadedRef = useRef(false)
  const allFoldersLoadPromiseRef = useRef<Promise<PriceFolder[]> | null>(null)

  const withoutTombstonedFolders = useCallback(
    <T extends { id: string }>(folders: T[]): T[] => {
      const tombstones = deletedFolderTombstonesRef.current
      if (tombstones.size === 0) return folders
      return folders.filter((f) => !tombstones.has(f.id))
    },
    [],
  )

  const withoutTombstonedMemoItems = useCallback(
    (items: PriceMemoItem[]): PriceMemoItem[] => {
      const tombstones = deletedFolderTombstonesRef.current
      if (tombstones.size === 0) return items
      return items.filter((m) => !tombstones.has(m.folder_id))
    },
    [],
  )

  const withoutTombstonedRecords = useCallback(
    (rows: PriceRecord[]): PriceRecord[] => {
      const tombstones = deletedFolderTombstonesRef.current
      if (tombstones.size === 0) return rows
      return rows.filter((r) => !tombstones.has(r.folder_id))
    },
    [],
  )

  const load = useCallback(
    async (opts?: {
      silent?: boolean
      preserveError?: boolean
      includeAllFolders?: boolean
    }): Promise<'ok' | 'aborted' | 'error'> => {
      const generation = loadGenerationRef.current
      const reorderGeneration = reorderGenerationRef.current
      const userIdAtStart = getCurrentAuthUserId()
      if (!userIdAtStart) return 'aborted'
      const includeAllFolders = opts?.includeAllFolders ?? true
      const startedVisibleLoad = !opts?.silent
      if (startedVisibleLoad) {
        visibleLoadRef.current.begin()
        setIsLoading(true)
      }
      if (!opts?.preserveError) setError(null)
      try {
        const fetchSnapshot = async (snapshotOpts: {
          includeAllFolders: boolean
        }) => {
          const memoListPromise = listMemoItems()
          const foldersPromise = snapshotOpts.includeAllFolders
            ? listFolders()
            : Promise.resolve(null as PriceFolder[] | null)
          const memoList = await memoListPromise
          const [folderList, recordList] = await Promise.all([
            foldersPromise,
            listRecordsForFolders(memoList.map((m) => m.folder_id)),
          ])
          return { folderList, memoList, recordList }
        }
        let { folderList, memoList, recordList } = await fetchSnapshot({
          includeAllFolders,
        })
        if (
          loadGenerationRef.current !== generation ||
          getCurrentAuthUserId() !== userIdAtStart
        ) {
          return 'aborted'
        }

        const tombstones = [...deletedFolderTombstonesRef.current]
        const returnedDeletedFolders = tombstones.filter((folderId) =>
          hasDeletedFolder(folderId, folderList ?? [], memoList),
        )
        if (returnedDeletedFolders.length > 0) {
          const retrySnapshot = await fetchSnapshot({ includeAllFolders: true })
          folderList = retrySnapshot.folderList
          memoList = retrySnapshot.memoList
          recordList = retrySnapshot.recordList
          if (
            loadGenerationRef.current !== generation ||
            getCurrentAuthUserId() !== userIdAtStart
          ) {
            return 'aborted'
          }
          const stillPresent = returnedDeletedFolders.filter((folderId) =>
            hasDeletedFolder(folderId, folderList ?? [], memoList),
          )
          for (const folderId of stillPresent) {
            deletedFolderTombstonesRef.current.delete(folderId)
          }
          if (stillPresent.length > 0) {
            setError(DELETED_FOLDER_PERSISTENCE_MESSAGE)
          }
        }
        for (const folderId of tombstones) {
          deletedFolderTombstonesRef.current.delete(folderId)
        }

        const preserveMemoOrder =
          !skipPreserveMemoOrderRef.current &&
          (reorderGenerationRef.current !== reorderGeneration ||
            reorderInFlightRef.current)
        setAllFolders((current) => {
          if (folderList == null) return current
          allFoldersLoadedRef.current = true
          return withoutTombstonedFolders(folderList)
        })
        setMemoItems((current) => {
          const visible = withoutTombstonedMemoItems(memoList)
          return preserveMemoOrder
            ? preserveCurrentMemoOrder(visible, current)
            : visible
        })
        setRecords(withoutTombstonedRecords(recordList))
        setLoadFailed(false)
        return 'ok'
      } catch (err) {
        if (
          loadGenerationRef.current !== generation ||
          getCurrentAuthUserId() !== userIdAtStart
        ) {
          return 'aborted'
        }
        const message = toUserMessage(err, '読み込みに失敗しました。')
        setError((current) =>
          opts?.preserveError && current ? current : message,
        )
        if (!opts?.silent) setLoadFailed(true)
        return 'error'
      } finally {
        if (opts?.silent) {
          visibleLoadRef.current.settle()
          if (getCurrentAuthUserId() === userIdAtStart) setIsLoading(false)
        }
        if (
          startedVisibleLoad &&
          visibleLoadRef.current.end() &&
          getCurrentAuthUserId() === userIdAtStart
        ) {
          setIsLoading(false)
        }
      }
    },
    [
      withoutTombstonedFolders,
      withoutTombstonedMemoItems,
      withoutTombstonedRecords,
    ],
  )

  const invalidateInFlightLoads = useCallback(() => {
    loadGenerationRef.current += 1
    reorderGenerationRef.current += 1
    reorderInFlightRef.current = false
  }, [])

  const ensureAllFoldersLoaded = useCallback(async (): Promise<PriceFolder[]> => {
    if (allFoldersLoadedRef.current) {
      return allFolders
    }
    if (allFoldersLoadPromiseRef.current) {
      return allFoldersLoadPromiseRef.current
    }
    const generation = ++allFoldersLoadGenerationRef.current
    const userIdAtStart = getCurrentAuthUserId()
    if (!userIdAtStart) return []
    const request = (async () => {
      try {
        const folderList = await listFolders()
        if (
          generation !== allFoldersLoadGenerationRef.current ||
          getCurrentAuthUserId() !== userIdAtStart
        ) {
          throw new Error('認証状態が変更されたため、品目の読み込みを中断しました。')
        }
        const visible = withoutTombstonedFolders(folderList)
        allFoldersLoadedRef.current = true
        setAllFolders(visible)
        return visible
      } catch (err) {
        if (
          generation === allFoldersLoadGenerationRef.current &&
          getCurrentAuthUserId() === userIdAtStart
        ) {
          setError(toUserMessage(err, '品目の読み込みに失敗しました。'))
        }
        throw err
      }
    })()
    allFoldersLoadPromiseRef.current = request
    try {
      return await request
    } finally {
      if (allFoldersLoadPromiseRef.current === request) {
        allFoldersLoadPromiseRef.current = null
      }
    }
  }, [allFolders, withoutTombstonedFolders])

  useEffect(() => {
    if (!addOpen || !authUserId) return
    void ensureAllFoldersLoaded().catch(() => {})
  }, [addOpen, authUserId, ensureAllFoldersLoaded])

  const refreshAfterMemoMutation = useCallback(() => {
    invalidateInFlightLoads()
    void load({ silent: true })
  }, [invalidateInFlightLoads, load])

  useEffect(() => {
    if (!authUserId) return
    return subscribeFolderDeleted((event) => {
      if (
        event.userId !== authUserId ||
        event.userId !== getCurrentAuthUserId()
      ) {
        return
      }
      const revisionAtDelete = getCatalogRevisions()
      const revisionBeforeDelete = catalogRevSeen.current
      deletedFolderTombstonesRef.current.add(event.folderId)
      loadGenerationRef.current += 1
      reorderGenerationRef.current += 1
      reorderInFlightRef.current = false
      catalogRevSeen.current = revisionAtDelete
      setAllFolders((prev) => prev.filter((f) => f.id !== event.folderId))
      setMemoItems((prev) => prev.filter((m) => m.folder_id !== event.folderId))
      setRecords((prev) => prev.filter((r) => r.folder_id !== event.folderId))
      setError(null)

      const generation = loadGenerationRef.current
      void load({ silent: true }).then((result) => {
        if (
          result === 'error' &&
          loadGenerationRef.current === generation &&
          getCurrentAuthUserId() === authUserId
        ) {
          const current = getCatalogRevisions()
          catalogRevSeen.current = {
            ...current,
            folders:
              (revisionBeforeDelete?.folders ?? revisionAtDelete.folders - 1),
          }
        }
      })
    })
  }, [authUserId, load])

  useEffect(() => {
    loadGenerationRef.current += 1
    reorderGenerationRef.current += 1
    reorderInFlightRef.current = false
    deletedFolderTombstonesRef.current = new Set()
    allFoldersLoadGenerationRef.current += 1
    allFoldersLoadedRef.current = false
    allFoldersLoadPromiseRef.current = null

    if (!authUserId) {
      catalogRevSeen.current = null
      visibleLoadRef.current.reset()
      const generation = loadGenerationRef.current
      void Promise.resolve().then(() => {
        if (
          loadGenerationRef.current !== generation ||
          getCurrentAuthUserId() !== null
        ) {
          return
        }
        setAllFolders([])
        setMemoItems([])
        setRecords([])
        setError(null)
        setIsLoading(false)
      })
      return
    }

    void (async () => {
      setError(null)
      setAllFolders([])
      setMemoItems([])
      setRecords([])
      const result = await load({ includeAllFolders: false })
      if (result === 'ok') {
        catalogRevSeen.current = getCatalogRevisions()
      }
    })()
  }, [authUserId, load])

  const invalidateResumeLoads = useCallback(() => {
    loadGenerationRef.current += 1
  }, [])

  const refreshFromServerResume = useCallback(async () => {
    const result = await load({ silent: true })
    if (result === 'ok') {
      catalogRevSeen.current = getCatalogRevisions()
    }
  }, [load])

  useResumeCatalogRefresh({
    active,
    enabled: authUserId != null,
    onResumeSignal: invalidateResumeLoads,
    onRefresh: refreshFromServerResume,
  })

  useExternalCatalogRefresh({
    active,
    tables: ['price_folders', 'price_records', 'price_memo_items'],
    onSignal: invalidateResumeLoads,
    onRefresh: refreshFromServerResume,
  })

  useEffect(() => {
    if (!active) return
    const cur = getCatalogRevisions()
    if (catalogRevSeen.current == null) {
      catalogRevSeen.current = cur
      return
    }
    const prev = catalogRevSeen.current
    const foldersChanged = cur.folders !== prev.folders
    const recordsChanged = cur.records !== prev.records
    catalogRevSeen.current = cur

    if (!foldersChanged && !recordsChanged) return

    if (foldersChanged) {
      loadGenerationRef.current += 1
      void (async () => {
        const result = await load({ silent: true })
        if (result === 'ok') {
          catalogRevSeen.current = getCatalogRevisions()
        } else if (result === 'error') {
          catalogRevSeen.current = prev
        }
      })()
      return
    }

    if (recordsChanged) {
      loadGenerationRef.current += 1
      const generation = loadGenerationRef.current
      const reorderGeneration = reorderGenerationRef.current
      const recordsRevAtStart = cur.records
      const userIdAtStart = getCurrentAuthUserId()
      if (!userIdAtStart) return
      void listMemoItems()
        .then((memoList) => {
          if (
            loadGenerationRef.current !== generation ||
            getCatalogRevisions().records !== recordsRevAtStart ||
            getCurrentAuthUserId() !== userIdAtStart
          ) {
            return null
          }
          const preserveMemoOrder =
            !skipPreserveMemoOrderRef.current &&
            (reorderGenerationRef.current !== reorderGeneration ||
              reorderInFlightRef.current)
          const visible = withoutTombstonedMemoItems(memoList)
          setMemoItems((current) =>
            preserveMemoOrder
              ? preserveCurrentMemoOrder(visible, current)
              : visible,
          )
          return listRecordsForFolders(visible.map((m) => m.folder_id))
        })
        .then((recordList) => {
          if (
            recordList == null ||
            loadGenerationRef.current !== generation ||
            getCatalogRevisions().records !== recordsRevAtStart ||
            getCurrentAuthUserId() !== userIdAtStart
          ) {
            return
          }
          setRecords(withoutTombstonedRecords(recordList))
        })
        .catch((err: unknown) => {
          if (
            loadGenerationRef.current === generation &&
            getCurrentAuthUserId() === userIdAtStart
          ) {
            setError(toUserMessage(err, '読み込みに失敗しました。'))
          }
        })
    }
  }, [
    active,
    load,
    withoutTombstonedMemoItems,
    withoutTombstonedRecords,
  ])

  const mergeFolderRecords = useCallback(async (folderId: string) => {
    const generation = loadGenerationRef.current
    const userIdAtStart = getCurrentAuthUserId()
    const rows = await listRecords(folderId)
    if (
      generation !== loadGenerationRef.current ||
      userIdAtStart !== getCurrentAuthUserId() ||
      deletedFolderTombstonesRef.current.has(folderId)
    ) {
      return
    }
    setRecords((prev) =>
      withoutTombstonedRecords([
        ...rows,
        ...prev.filter((r) => r.folder_id !== folderId),
      ]),
    )
  }, [withoutTombstonedRecords])

  const interactionsLocked = mutating

  const { commitReorder, waitForReorder } = useMemoItemReorder({
    memoItems,
    setMemoItems,
    setError,
    load,
    interactionsLocked,
    refs: {
      reorderGenerationRef,
      reorderInFlightRef,
      loadGenerationRef,
      skipPreserveMemoOrderRef,
    },
    onSuccess: isMobile
      ? undefined
      : (message) => setReorderAnnouncement(message),
  })

  const handleMobileReorderCommit = useCallback(
    async (draggedId: string, beforeId: string | null) => {
      const expectedIds = memoItems.map((m) => m.folder_id)
      const result = await commitReorder(draggedId, beforeId)
      if (result !== 'ok') return
      const nextIds = reorderIds(expectedIds, draggedId, beforeId)
      const position = nextIds.indexOf(draggedId) + 1
      const item = memoItems.find((m) => m.folder_id === draggedId)
      if (!item || position < 1) return
      const name = item.folder.name
      setReorderAnnouncement(`${name}を${position}番目に移動しました`)
    },
    [commitReorder, memoItems, setReorderAnnouncement],
  )

  const byFolder = useMemo(() => recordsByFolderId(records), [records])
  const memoFolderIds = useMemo(
    () => new Set(memoItems.map((m) => m.folder_id)),
    [memoItems],
  )
  const dragIds = useMemo(
    () => memoItems.map((m) => m.folder_id),
    [memoItems],
  )

  const foldersForPick = useMemo(() => {
    return allFolders
      .filter((f) => !memoFolderIds.has(f.id))
      .sort((a, b) =>
        nameCollator.compare(
          folderSortKey(a.name, a.reading),
          folderSortKey(b.name, b.reading),
        ),
      )
  }, [allFolders, memoFolderIds])

  const pickableFolders = useMemo(() => {
    const q = newName.trim()
    if (!q) return []
    return filterFolders(foldersForPick, q)
  }, [foldersForPick, newName])
  // 入力した品目がもうメモにあれば、「一致しない」ではなくそのことを伝える
  const alreadyOnMemoText = useMemo(() => {
    const q = newName.trim()
    if (!q) return null
    const folders = memoItems.map((m) => m.folder)
    const exact = findFolderByName(folders, q)
    if (exact) return `「${exact.name}」はすでにメモにあります`
    const matches = filterFolders(folders, q)
    if (matches.length === 0) return null
    return matches.length === 1
      ? `「${matches[0].name}」はすでにメモにあります`
      : `「${matches[0].name}」など${matches.length}件はすでにメモにあります`
  }, [memoItems, newName])
  const hasExistingFolderName = Boolean(
    findFolderByName(allFolders, newName.trim()),
  )

  const clearFocusFolder = useCallback(() => {
    setFocusFolderId(null)
  }, [])

  const applyMemoItemLocally = useCallback((item: PriceMemoItem) => {
    setMemoItems((prev) => {
      if (deletedFolderTombstonesRef.current.has(item.folder_id)) return prev
      if (prev.some((m) => m.folder_id === item.folder_id)) return prev
      return [item, ...prev]
    })
  }, [])

  const putOnMemo = useCallback(
    async (folder: PriceFolder) => {
      await waitForReorder()
      const item = await addMemoItem(folder.id)
      setSelectedFolderId(folder.id)
      invalidateInFlightLoads()
      try {
        await mergeFolderRecords(folder.id)
      } catch (err) {
        applyMemoItemLocally(item)
        setError(
          toUserMessage(
            err,
            'メモに追加しましたが、記録の読み込みに失敗しました。',
          ),
        )
        return item
      }
      applyMemoItemLocally(item)
      return item
    },
    [applyMemoItemLocally, invalidateInFlightLoads, mergeFolderRecords, waitForReorder],
  )

  const selectedId = memoItems.some((m) => m.folder_id === selectedFolderId)
    ? selectedFolderId
    : (memoItems[0]?.folder_id ?? null)

  const addFolderToMemo = async (folder: PriceFolder) => {
    setMutating(true)
    setError(null)
    try {
      await putOnMemo(folder)
      setNewName('')
      setNewReading('')
      setReadingExpanded(false)
      setAddOpen(false)
    } catch (err) {
      setError(toUserMessage(err, 'メモへの追加に失敗しました。'))
    } finally {
      setMutating(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed) return
    setError(null)
    setMutating(true)
    let folder: PriceFolder | undefined
    let createdNewFolder = false
    try {
      const folderCatalog = await ensureAllFoldersLoaded()
      folder = findFolderByName(folderCatalog, trimmed)
      if (!folder) {
        folder = await createFolder(trimmed, newReading.trim() || null)
        createdNewFolder = true
      }

      const alreadyOnMemo = memoFolderIds.has(folder.id)
      if (alreadyOnMemo) {
        const folderId = folder.id
        setSelectedFolderId(folderId)
        // 追加欄が閉じてから、その品目まで動かす
        requestAnimationFrame(() =>
          cardRefs.current.get(folderId)?.scrollIntoView({ block: 'center' }),
        )
      } else {
        await putOnMemo(folder)
      }
      if (createdNewFolder) {
        setAllFolders((prev) =>
          prev.some((f) => f.id === folder!.id) ? prev : [...prev, folder!],
        )
      }
      setNewName('')
      setNewReading('')
      setReadingExpanded(false)
      setAddOpen(false)
    } catch (err) {
      const createdFolder = folder
      if (createdNewFolder && createdFolder) {
        setAllFolders((prev) =>
          prev.some((f) => f.id === createdFolder.id)
            ? prev
            : [...prev, createdFolder],
        )
      }
      setError(toUserMessage(err, '追加に失敗しました。'))
    } finally {
      setMutating(false)
    }
  }

  const removeFromMemo = useCallback(async (folderId: string) => {
    if (interactionsLocked) return
    setMutating(true)
    setError(null)
    try {
      await waitForReorder()
      await removeMemoItem(folderId)
      toast.success('メモから外しました。記録は残っています')
      refreshAfterMemoMutation()
      setMemoItems((prev) => prev.filter((m) => m.folder_id !== folderId))
      setRecords((prev) => prev.filter((r) => r.folder_id !== folderId))
    } catch (err) {
      if (isMissingTargetError(err)) {
        setMemoItems((prev) => prev.filter((m) => m.folder_id !== folderId))
        setRecords((prev) => prev.filter((r) => r.folder_id !== folderId))
        void load({ silent: true, preserveError: true })
      }
      setError(toUserMessage(err, 'メモから外せませんでした。'))
    } finally {
      setMutating(false)
    }
  }, [interactionsLocked, load, refreshAfterMemoMutation, waitForReorder])

  const handleDragEnd = useCallback(
    async (result: DragEndResult) => {
      if (interactionsLocked) return
      if (result.action === 'cancel') return
      if (result.payload.kind !== 'memo-folder') return

      if (result.action === 'delete') {
        await removeFromMemo(result.payload.id)
        return
      }

      if (result.action === 'reorder') {
        await commitReorder(result.payload.id, result.beforeId)
      }
    },
    [commitReorder, interactionsLocked, removeFromMemo],
  )

  const handleSaved = (record: PriceRecord) => {
    if (deletedFolderTombstonesRef.current.has(record.folder_id)) return
    loadGenerationRef.current += 1
    setRecords((prev) => withoutTombstonedRecords([record, ...prev]))
    setRecordStoreCandidate({
      recordedAt: record.recorded_at,
      storeName: record.store_name,
    })
  }

  const memoList = (
    <MemoList selectedId={isMobile ? null : selectedId}>
      {memoItems.map((item, index) => (
        <FolderMemoCard
          key={item.id}
          folderId={item.folder_id}
          folderName={item.folder.name}
          records={byFolder.get(item.folder_id) ?? []}
          recordStoreCandidate={recordStoreCandidate}
          forceOpen={focusFolderId === item.folder_id}
          onForceOpenHandled={clearFocusFolder}
          rootRef={(el) => {
            if (el) cardRefs.current.set(item.folder_id, el)
            else cardRefs.current.delete(item.folder_id)
          }}
          onSaved={handleSaved}
          dragEnabled={!isMobile && !interactionsLocked}
          mobileReorderEnabled={isMobile && !interactionsLocked}
          mobileReorderIndex={index}
          mobileReorderTotal={memoItems.length}
          onRemoveFromMemo={() => void removeFromMemo(item.folder_id)}
          detailContainer={isMobile ? undefined : detailContainer}
          selected={selectedId === item.folder_id}
          today={today}
          onSelect={() => setSelectedFolderId(item.folder_id)}
          onOpenFolder={
            onOpenFolder ? () => onOpenFolder(item.folder_id) : undefined
          }
        />
      ))}
    </MemoList>
  )

  const showDetail = !isMobile && memoItems.length > 0
  const toggleAdd = () => {
    setAddOpen((v) => !v)
    // 入力欄は一覧の上に開くので、下の方で押しても見えるようにする
    if (isMobile && !addOpen) window.scrollTo(0, 0)
  }
  const addButton = isMobile ? (
    <button
      type="button"
      aria-label="メモを追加"
      aria-expanded={addOpen}
      onClick={toggleAdd}
      className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--rm-primary)] text-white shadow-[var(--rm-shadow-popover)] transition-colors select-none [-webkit-touch-callout:none] hover:bg-[var(--rm-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]"
    >
      <Plus
        aria-hidden="true"
        className={`h-7 w-7 transition-transform ${addOpen ? 'rotate-45' : ''}`}
      />
    </button>
  ) : (
    <Button
      onClick={toggleAdd}
      className="select-none [-webkit-touch-callout:none]"
      aria-expanded={addOpen}
    >
      <ListPlus aria-hidden="true" className="h-4 w-4" />
      メモを追加
    </Button>
  )

  const page = (
    <div
      className={
        // 幅と列はフォルダの詳細とそろえる
        showDetail
          ? 'mx-auto grid h-[calc(100dvh-3rem)] max-w-[70rem] grid-cols-[17rem_minmax(0,1fr)] gap-4 2xl:grid-cols-[21rem_minmax(0,1fr)]'
          : 'mx-auto lg:max-w-[70rem]'
      }
    >
      <section
        className={
          // スマホでは品目ごとの枠だけにし、外側の枠は付けない
          isMobile
            ? // 最後の品目が右下のボタンに隠れないだけの余白を取る
              'flex flex-col gap-2 pb-16'
            : `rm-card flex min-h-0 flex-col gap-3 rounded-[var(--rm-radius-panel)] p-4 ${showDetail ? '' : 'min-h-[calc(100dvh-3rem)]'}`
        }
      >
        <MemoMobileReorderLiveRegion message={reorderAnnouncement} />
        <ScrollToTopButton beside={isMobile} />
        {isMobile ? (
          <>
            <h2 className="sr-only">買い物メモ</h2>
            {addButton}
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">買い物メモ</h2>
            {addButton}
          </div>
        )}

        {addOpen && (
          <div className="space-y-2 rounded-[var(--rm-radius-card)] bg-[var(--rm-surface-muted)] p-3">
            <form
              onSubmit={(e) => void handleCreate(e)}
              className={`flex flex-col gap-2 ${showDetail ? '' : 'sm:flex-row'}`}
            >
              <div className="flex min-w-0 flex-1 gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    const value = e.target.value
                    if (value !== newName) {
                      setNewReading('')
                      setReadingExpanded(false)
                    }
                    setNewName(value)
                  }}
                  placeholder="品目名"
                  aria-label="品目名"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 rm-field px-3 py-2 text-sm"
                  disabled={interactionsLocked}
                  autoFocus
                />
                {newName.trim() &&
                  !hasExistingFolderName &&
                  pickableFolders.length === 0 &&
                  !readingExpanded && (
                  <button
                    type="button"
                    onClick={() => setReadingExpanded(true)}
                    disabled={interactionsLocked || readingExpanded}
                    className="shrink-0 rounded-md border border-[var(--rm-border)] px-2 text-xs text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-subtle)] disabled:opacity-50"
                  >
                    + 読み仮名
                  </button>
                )}
              </div>
              <Button
                type="submit"
                disabled={interactionsLocked || !newName.trim()}
              >
                追加
              </Button>
            </form>
            {newName.trim() && pickableFolders.length > 0 ? (
              <ul className="max-h-48 divide-y divide-[var(--rm-border-subtle)] overflow-y-auto rounded-md border border-[var(--rm-border-subtle)] bg-[var(--rm-surface)]">
                {pickableFolders.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      disabled={interactionsLocked}
                      onClick={() => void addFolderToMemo(f)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--rm-surface-subtle)] disabled:opacity-50"
                    >
                      <span className="min-w-0 truncate font-bold text-[var(--rm-text-primary)]">
                        {f.name}
                      </span>
                      <span className="shrink-0 text-xs text-[var(--rm-text-muted)]">
                        メモに追加
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : newName.trim() && readingExpanded ? (
              <input
                type="text"
                value={newReading}
                onChange={(e) => setNewReading(e.target.value)}
                placeholder="読み仮名（任意）"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={interactionsLocked}
                className="w-full rm-field px-3 py-2 text-sm"
              />
            ) : alreadyOnMemoText ? (
              <p className="text-center text-sm text-[var(--rm-text-muted)]">
                {alreadyOnMemoText}
              </p>
            ) : allFolders.length > 0 && foldersForPick.length === 0 ? (
              <p className="text-center text-sm text-[var(--rm-text-muted)]">
                フォルダの品目は、すべてメモに入っています
              </p>
            ) : newName.trim() && foldersForPick.length > 0 ? (
              <p className="text-center text-sm text-[var(--rm-text-muted)]">
                一致する品目がありません。
              </p>
            ) : null}
          </div>
        )}

        {error && !loadFailed && <PageError>{error}</PageError>}

        {isLoading ? (
          <LoadingMessage />
        ) : loadFailed ? (
          <LoadError onRetry={() => void load()} />
        ) : memoItems.length === 0 ? (
          <EmptyState title="まだメモがありません">
            買う予定の品目を{isMobile ? '右下の＋' : '「メモを追加」'}で並べておくと、店頭の値段を前の記録と比べられます。
          </EmptyState>
        ) : (
          // 画面の向きが変わっても入力中の値を失わないよう、どの幅でも同じ組み立てにする
          <div
            className={
              isMobile
                ? ''
                : 'rm-scrollbar-stable -ml-2 -mr-4 min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5'
            }
          >
            <MemoMobileReorderProvider
              folderIds={dragIds}
              disabled={!isMobile || interactionsLocked}
              onCommit={(draggedId, beforeId) => {
                void handleMobileReorderCommit(draggedId, beforeId)
              }}
              onAnnounce={setReorderAnnouncement}
            >
              {memoList}
            </MemoMobileReorderProvider>
          </div>
        )}
      </section>
      {showDetail && (
        <div className="relative min-h-0">
          <section
            ref={setDetailContainer}
            aria-label="値段の比較"
            // バーの場所は右の余白にはみ出させ、枠の右端をそろえる
            className="rm-scrollbar-stable -mr-3 h-full overflow-y-auto"
          />
          <MemoTrashZone />
        </div>
      )}
    </div>
  )

  return (
    <TrashDragProvider onDragEnd={handleDragEnd}>
      <MemoListRegistrar ids={dragIds} />
      {page}
    </TrashDragProvider>
  )
}

function MemoListRegistrar({ ids }: { ids: string[] }) {
  const { registerList } = useTrashDrag()
  useEffect(() => {
    registerList('memo-folder', ids)
  }, [ids, registerList])
  return null
}
