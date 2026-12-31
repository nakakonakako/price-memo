import {
  useCallback,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { reorderIds } from '@/lib/listOrder'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import {
  isMemoReorderStaleError,
  reorderMemoItems,
  type PriceMemoItem,
} from '../api/memoApi'

export const MEMO_REORDER_STALE_MESSAGE =
  'メモの一覧が変更されました。もう一度並べ替えてください。'

export const MEMO_REORDER_UNKNOWN_ORDER_MESSAGE =
  '並べ替えの結果を確認できませんでした。しばらくしてから再度お試しください。'

export function memoReorderFailureMessage(err: unknown): string {
  if (isMemoReorderStaleError(err)) return MEMO_REORDER_STALE_MESSAGE
  return '並べ替えの保存に失敗しました。'
}

type LoadFn = (opts?: {
  silent?: boolean
  preserveError?: boolean
}) => Promise<'ok' | 'aborted' | 'error'>

type Refs = {
  reorderGenerationRef: { current: number }
  reorderInFlightRef: { current: boolean }
  loadGenerationRef: { current: number }
  skipPreserveMemoOrderRef: { current: boolean }
}

/** 保存待ちの並べ替えのまとまり。1つ失敗したら、残りは送らない */
type ReorderBatch = { waiting: number }

type Args = {
  memoItems: PriceMemoItem[]
  setMemoItems: Dispatch<SetStateAction<PriceMemoItem[]>>
  setError: Dispatch<SetStateAction<string | null>>
  load: LoadFn
  interactionsLocked: boolean
  refs: Refs
  onSuccess?: (message: string) => void
}

export function useMemoItemReorder({
  memoItems,
  setMemoItems,
  setError,
  load,
  interactionsLocked,
  refs,
  onSuccess,
}: Args) {
  const {
    reorderGenerationRef,
    reorderInFlightRef,
    loadGenerationRef,
    skipPreserveMemoOrderRef,
  } = refs

  const batchRef = useRef<ReorderBatch | null>(null)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  // 保存中に続けて並べ替えたとき、画面の並びを起点にする
  const itemsRef = useRef(memoItems)
  useLayoutEffect(() => {
    itemsRef.current = memoItems
  }, [memoItems])

  /** 並べ替えの保存がすべて終わるのを待つ。追加や削除で、送る並びがずれないようにする */
  const waitForReorder = useCallback(async () => {
    await queueRef.current
  }, [])

  const commitReorder = useCallback(
    async (
      draggedId: string,
      beforeId: string | null,
    ): Promise<'ok' | 'skipped' | 'locked'> => {
      if (interactionsLocked) return 'locked'

      const userIdAtStart = getCurrentAuthUserId()
      if (!userIdAtStart) return 'skipped'

      const prev = itemsRef.current
      const expectedIds = prev.map((m) => m.folder_id)
      const ids = reorderIds(expectedIds, draggedId, beforeId)
      if (
        ids.length === expectedIds.length &&
        ids.every((id, i) => id === expectedIds[i])
      ) {
        return 'skipped'
      }

      // 品目の削除やアカウントの切り替えで打ち切られていたら、新しく始める
      const batch =
        reorderInFlightRef.current && batchRef.current
          ? batchRef.current
          : { waiting: 0 }
      batchRef.current = batch
      batch.waiting += 1
      reorderGenerationRef.current += 1
      loadGenerationRef.current += 1
      reorderInFlightRef.current = true
      setError(null)

      const map = new Map(prev.map((m) => [m.folder_id, m]))
      const next = ids
        .map((folderId, sort_order) => {
          const m = map.get(folderId)
          return m ? { ...m, sort_order } : null
        })
        .filter((m): m is PriceMemoItem => m != null)
      itemsRef.current = next
      setMemoItems(next)

      const isCurrent = () =>
        batchRef.current === batch &&
        reorderInFlightRef.current &&
        getCurrentAuthUserId() === userIdAtStart
      const finishBatch = () => {
        batchRef.current = null
        reorderInFlightRef.current = false
        reorderGenerationRef.current += 1
      }

      const save = async (): Promise<'ok' | 'skipped'> => {
        if (!isCurrent()) return 'skipped'
        try {
          await reorderMemoItems(expectedIds, ids)
          if (!isCurrent()) return 'skipped'
          batch.waiting -= 1
          if (batch.waiting === 0) finishBatch()
          onSuccess?.('並べ替えを保存しました')
          return 'ok'
        } catch (err) {
          if (!isCurrent()) return 'skipped'
          finishBatch()
          setError(memoReorderFailureMessage(err))
          loadGenerationRef.current += 1
          const loadGenerationAtReload = loadGenerationRef.current
          skipPreserveMemoOrderRef.current = true
          const loadResult = await load({ silent: true, preserveError: true })
          skipPreserveMemoOrderRef.current = false
          const reloadStillValid =
            getCurrentAuthUserId() === userIdAtStart &&
            loadGenerationRef.current === loadGenerationAtReload
          if (loadResult !== 'ok' && reloadStillValid) {
            setMemoItems(prev)
            setError((current) =>
              current
                ? `${current} ${MEMO_REORDER_UNKNOWN_ORDER_MESSAGE}`
                : MEMO_REORDER_UNKNOWN_ORDER_MESSAGE,
            )
          }
          return 'skipped'
        }
      }

      const saved = queueRef.current.then(save)
      queueRef.current = saved.catch(() => undefined)
      return saved
    },
    [
      interactionsLocked,
      load,
      onSuccess,
      reorderGenerationRef,
      reorderInFlightRef,
      loadGenerationRef,
      setError,
      setMemoItems,
      skipPreserveMemoOrderRef,
    ],
  )

  return { commitReorder, waitForReorder }
}
