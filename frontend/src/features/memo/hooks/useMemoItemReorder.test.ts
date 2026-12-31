// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { applyAuthIdentity, resetAuthIdentityForTests } from '@/lib/authIdentity'
import {
  MEMO_REORDER_UNKNOWN_ORDER_MESSAGE,
  useMemoItemReorder,
} from './useMemoItemReorder'

const reorderMemoItems = vi.fn()

vi.mock('../api/memoApi', () => ({
  reorderMemoItems: (...args: unknown[]) => reorderMemoItems(...args),
  isMemoReorderStaleError: (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false
    return (err as { code?: string }).code === 'PM001'
  },
}))

vi.mock('@/features/stores/api/storesApi', () => ({
  createStore: vi.fn(),
  listStores: vi.fn(),
}))

function memoItem(folderId: string, sortOrder: number) {
  return {
    id: `memo-${folderId}`,
    user_id: 'user-a',
    folder_id: folderId,
    sort_order: sortOrder,
    created_at: '2026-01-01T00:00:00Z',
    folder: {
      id: folderId,
      user_id: 'user-a',
      name: folderId,
      created_at: '2026-01-01T00:00:00Z',
    },
  }
}

describe('useMemoItemReorder', () => {
  const reorderGenerationRef = { current: 0 }
  const reorderInFlightRef = { current: false }
  const loadGenerationRef = { current: 0 }
  const skipPreserveMemoOrderRef = { current: false }

  beforeEach(() => {
    resetAuthIdentityForTests()
    reorderMemoItems.mockReset()
    reorderGenerationRef.current = 0
    reorderInFlightRef.current = false
    loadGenerationRef.current = 0
    skipPreserveMemoOrderRef.current = false
    applyAuthIdentity({
      access_token: 'token-a',
      refresh_token: 'refresh',
      expires_in: 3600,
      token_type: 'bearer',
      user: {
        id: 'user-a',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'a@example.com',
        app_metadata: {},
        user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    })
  })

  afterEach(() => {
    resetAuthIdentityForTests()
  })

  it('reverts optimistic order when reorder fails and reload fails', async () => {
    const initial = [memoItem('folder-a', 0), memoItem('folder-b', 1)]
    let items = initial
    const setMemoItems = vi.fn((updater: typeof items | ((prev: typeof items) => typeof items)) => {
      items = typeof updater === 'function' ? updater(items) : updater
    })
    const setError = vi.fn()
    const load = vi.fn().mockResolvedValue('error')
    reorderMemoItems.mockRejectedValue({ code: '08006' })

    const { result } = renderHook(() =>
      useMemoItemReorder({
        memoItems: items,
        setMemoItems,
        setError,
        load,
        interactionsLocked: false,
        refs: {
          reorderGenerationRef,
          reorderInFlightRef,
          loadGenerationRef,
          skipPreserveMemoOrderRef,
        },
      }),
    )

    await act(async () => {
      await result.current.commitReorder('folder-b', 'folder-a')
    })

    await waitFor(() => {
      expect(setMemoItems).toHaveBeenCalled()
      expect(items.map((m) => m.folder_id)).toEqual(['folder-a', 'folder-b'])
      expect(setError).toHaveBeenCalled()
    })
    const lastError = setError.mock.calls.at(-1)?.[0]
    expect(
      typeof lastError === 'function'
        ? lastError('並べ替えの保存に失敗しました。')
        : lastError,
    ).toContain(MEMO_REORDER_UNKNOWN_ORDER_MESSAGE)
    expect(skipPreserveMemoOrderRef.current).toBe(false)
  })

  it('does not restore optimistic order when reload aborts after account switch', async () => {
    const initial = [memoItem('folder-a', 0), memoItem('folder-b', 1)]
    const afterSwitch = [memoItem('folder-c', 0)]
    let items = initial
    const setMemoItems = vi.fn((updater: typeof items | ((prev: typeof items) => typeof items)) => {
      items = typeof updater === 'function' ? updater(items) : updater
    })
    const setError = vi.fn()
    const load = vi.fn().mockImplementation(async () => {
      items = afterSwitch
      applyAuthIdentity({
        access_token: 'token-b',
        refresh_token: 'refresh',
        expires_in: 3600,
        token_type: 'bearer',
        user: {
          id: 'user-b',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'b@example.com',
          app_metadata: {},
          user_metadata: {},
          created_at: '2026-01-01T00:00:00Z',
        },
      })
      return 'aborted'
    })
    reorderMemoItems.mockRejectedValue({ code: '08006' })

    const { result } = renderHook(() =>
      useMemoItemReorder({
        memoItems: items,
        setMemoItems,
        setError,
        load,
        interactionsLocked: false,
        refs: {
          reorderGenerationRef,
          reorderInFlightRef,
          loadGenerationRef,
          skipPreserveMemoOrderRef,
        },
      }),
    )

    await act(async () => {
      await result.current.commitReorder('folder-b', 'folder-a')
    })

    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })

    expect(items.map((m) => m.folder_id)).toEqual(['folder-c'])
    const restoreCalls = setMemoItems.mock.calls.filter((call) => {
      const arg = call[0]
      if (typeof arg !== 'function') return arg === initial
      return arg(initial) === initial
    })
    expect(restoreCalls).toHaveLength(0)
  })

  it('does not restore optimistic order when reload aborts after load generation changes', async () => {
    const initial = [memoItem('folder-a', 0), memoItem('folder-b', 1)]
    const fresher = [memoItem('folder-x', 0), memoItem('folder-y', 1)]
    let items = initial
    const setMemoItems = vi.fn((updater: typeof items | ((prev: typeof items) => typeof items)) => {
      items = typeof updater === 'function' ? updater(items) : updater
    })
    const setError = vi.fn()
    const load = vi.fn().mockImplementation(async () => {
      loadGenerationRef.current += 1
      items = fresher
      return 'aborted'
    })
    reorderMemoItems.mockRejectedValue({ code: '08006' })

    const { result } = renderHook(() =>
      useMemoItemReorder({
        memoItems: items,
        setMemoItems,
        setError,
        load,
        interactionsLocked: false,
        refs: {
          reorderGenerationRef,
          reorderInFlightRef,
          loadGenerationRef,
          skipPreserveMemoOrderRef,
        },
      }),
    )

    await act(async () => {
      await result.current.commitReorder('folder-b', 'folder-a')
    })

    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })

    expect(items.map((m) => m.folder_id)).toEqual(['folder-x', 'folder-y'])
    const restoreCalls = setMemoItems.mock.calls.filter((call) => {
      const arg = call[0]
      if (typeof arg !== 'function') return false
      const applied = arg(fresher)
      return applied === initial || applied.map((m) => m.folder_id).join() === 'folder-a,folder-b'
    })
    expect(restoreCalls).toHaveLength(0)
  })

  describe('保存中に続けて並べ替えたとき', () => {
    const order = (items: { folder_id: string }[]) =>
      items.map((m) => m.folder_id.replace('folder-', '')).join('')

    function setup() {
      const saves: { resolve: () => void; reject: (e: unknown) => void }[] = []
      reorderMemoItems.mockImplementation(
        () =>
          new Promise<void>((resolve, reject) => {
            saves.push({ resolve, reject })
          }),
      )
      const setError = vi.fn()
      const load = vi.fn().mockResolvedValue('ok')
      const { result } = renderHook(() => {
        const [items, setItems] = useState(
          ['folder-a', 'folder-b', 'folder-c'].map(memoItem),
        )
        const reorder = useMemoItemReorder({
          memoItems: items,
          setMemoItems: setItems,
          setError,
          load,
          interactionsLocked: false,
          refs: {
            reorderGenerationRef,
            reorderInFlightRef,
            loadGenerationRef,
            skipPreserveMemoOrderRef,
          },
        })
        return { ...reorder, items }
      })
      const move = (id: string, before: string | null) =>
        act(async () => {
          void result.current.commitReorder(id, before)
        })
      return { result, saves, load, setError, move }
    }

    it('2回目もすぐ画面に出し、1回目が終わってから送る', async () => {
      const { result, saves, move } = setup()
      await move('folder-c', 'folder-a')
      await move('folder-a', null)

      expect(order(result.current.items)).toBe('cba')
      expect(reorderMemoItems).toHaveBeenCalledTimes(1)

      let waited = false
      const waiting = result.current.waitForReorder().then(() => {
        waited = true
      })
      await act(async () => saves[0].resolve())
      expect(reorderMemoItems.mock.calls).toEqual([
        [
          ['folder-a', 'folder-b', 'folder-c'],
          ['folder-c', 'folder-a', 'folder-b'],
        ],
        [
          ['folder-c', 'folder-a', 'folder-b'],
          ['folder-c', 'folder-b', 'folder-a'],
        ],
      ])
      expect(reorderInFlightRef.current).toBe(true)
      expect(waited).toBe(false)

      await act(async () => saves[1].resolve())
      await waiting
      expect(reorderInFlightRef.current).toBe(false)
      expect(order(result.current.items)).toBe('cba')
    })

    it('1回目に失敗したら残りは送らず、次の並べ替えは送れる', async () => {
      const { saves, load, setError, move } = setup()
      await move('folder-c', 'folder-a')
      await move('folder-a', null)
      await act(async () => saves[0].reject({ code: '08006' }))

      expect(reorderMemoItems).toHaveBeenCalledTimes(1)
      expect(load).toHaveBeenCalledTimes(1)
      expect(setError).toHaveBeenLastCalledWith('並べ替えの保存に失敗しました。')

      await move('folder-b', 'folder-c')
      expect(reorderMemoItems).toHaveBeenCalledTimes(2)
      await act(async () => saves[1].resolve())
      expect(reorderInFlightRef.current).toBe(false)
    })

    it('途中で品目の削除などに打ち切られたら、残りは送らない', async () => {
      const { saves, move } = setup()
      await move('folder-c', 'folder-a')
      await move('folder-a', null)
      reorderGenerationRef.current += 1
      reorderInFlightRef.current = false
      await act(async () => saves[0].resolve())

      expect(reorderMemoItems).toHaveBeenCalledTimes(1)
    })
  })
})
