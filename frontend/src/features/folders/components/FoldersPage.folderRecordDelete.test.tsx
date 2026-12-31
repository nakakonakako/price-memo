// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { PriceRecord } from '@/features/records/types'
import type { PriceFolder } from '../types'

if (typeof globalThis.PointerEvent === 'undefined') {
  globalThis.PointerEvent = class extends MouseEvent {
    readonly pointerId: number
    readonly pointerType: string
    readonly isPrimary: boolean

    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params)
      this.pointerId = params.pointerId ?? 0
      this.pointerType = params.pointerType ?? 'mouse'
      this.isPrimary = params.isPrimary ?? true
    }
  } as typeof PointerEvent
}

const useMediaQuery = vi.fn()
const deleteRecord = vi.fn()
const listAllRecords = vi.fn()
const listRecords = vi.fn()
const renameFolderInPage = vi.fn()
const removeFolder = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn(), onAuthStateChange: vi.fn() },
  },
}))

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => useMediaQuery(query),
}))

vi.mock('../hooks/useFolders', () => ({
  useFolders: () => ({
    folders: [folder],
    isLoading: false,
    isMutating: false,
    error: null,
    create: vi.fn(),
    rename: (...args: unknown[]) => renameFolderInPage(...args),
    remove: (id: string) => removeFolder(id),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/features/records/api/recordsApi', () => ({
  createRecord: vi.fn(),
  deleteRecord: (...args: unknown[]) => deleteRecord(...args),
  listAllRecords: () => listAllRecords(),
  listRecords: (...args: unknown[]) => listRecords(...args),
  updateRecord: vi.fn(),
}))

const { getStoresCached } = vi.hoisted(() => ({
  getStoresCached: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/features/stores/api/storesApi', () => ({
  createStore: vi.fn(),
  deleteStore: vi.fn(),
  filterStores: () => [],
  findStoreByName: () => null,
  getStoresCached,
  getStoresCacheEpoch: vi.fn().mockReturnValue(0),
  peekStoresCache: vi.fn().mockReturnValue([]),
  removeFromStoresCache: vi.fn(),
  renameStore: vi.fn(),
  setStoresCache: vi.fn(),
  upsertStoresCache: vi.fn(),
}))

vi.mock('@/features/trends/components/FolderTrendPanel', () => ({
  FolderTrendPanel: () => null,
}))

vi.mock('@/components/ScrollToTopButton', () => ({
  ScrollToTopButton: () => null,
}))

import { installBackLayers } from '@/lib/backLayers'
import { FoldersPage } from './FoldersPage'

const folder: PriceFolder = {
  id: 'folder-1',
  user_id: 'user-1',
  name: '牛乳（ぎゅうにゅう）',
  created_at: '2026-01-01T00:00:00Z',
}

const recordA: PriceRecord = {
  id: 'record-a',
  user_id: 'user-1',
  folder_id: folder.id,
  recorded_at: '2026-03-02',
  store_name: '店A',
  price: 200,
  amount: 1,
  unit: '本',
  note: null,
  receipt_item_id: null,
  label_image_path: null,
  sort_order: 0,
  created_at: '2026-03-02T00:00:00Z',
  updated_at: '2026-03-02T00:00:00Z',
}

const recordB: PriceRecord = {
  ...recordA,
  id: 'record-b',
  recorded_at: '2026-03-01',
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
}

function ensurePointerCapture() {
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = vi.fn()
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = vi.fn()
  }
}

function dispatchPointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  target: HTMLElement,
  init: {
    clientX: number
    clientY: number
    pointerId: number
    button?: number
  },
) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: init.clientX,
      clientY: init.clientY,
      pointerId: init.pointerId,
      pointerType: 'mouse',
      isPrimary: true,
      button: init.button ?? 0,
    }),
  )
}

function pointerDrag(
  target: HTMLElement,
  points: Array<{ clientX: number; clientY: number; pointerId: number }>,
) {
  const [first, ...moves] = points
  dispatchPointer('pointerdown', target, { ...first, button: 0 })
  for (const point of moves) {
    dispatchPointer('pointermove', target, point)
  }
  const last = points[points.length - 1]
  dispatchPointer('pointerup', target, { ...last, button: 0 })
}

function mockRect(el: HTMLElement, rect: Partial<DOMRect>) {
  const full: DOMRect = {
    x: rect.left ?? 0,
    y: rect.top ?? 0,
    width: rect.width ?? 200,
    height: rect.height ?? 48,
    top: rect.top ?? 0,
    left: rect.left ?? 0,
    right: (rect.left ?? 0) + (rect.width ?? 200),
    bottom: (rect.top ?? 0) + (rect.height ?? 48),
    toJSON: () => ({}),
  }
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(full)
}

// 日付の書き方はPCとスマホで違うので、id で探す
function queryRecordRow(record: PriceRecord) {
  return document.querySelector<HTMLElement>(`[data-record-id="${record.id}"]`)
}

function findRecordListItem(record: PriceRecord) {
  const li = queryRecordRow(record)
  if (!li?.querySelector('button[aria-label="複製"]')) {
    throw new Error('record list item not found')
  }
  return li
}

function findSwipeSurface(li: HTMLElement) {
  const root = li.firstElementChild
  if (!root) throw new Error('swipe root not found')
  const surface = Array.from(root.children).find((el) =>
    el.classList.contains('bg-inherit'),
  )
  if (!(surface instanceof HTMLElement)) {
    throw new Error('swipe surface not found')
  }
  return surface
}

function performLeftSwipe(
  surface: HTMLElement,
  opts?: { distance?: number; rowWidth?: number },
) {
  const distance = opts?.distance ?? 160
  const rowWidth = opts?.rowWidth ?? 320
  const swipeRoot = surface.closest('.relative.overflow-hidden') as HTMLElement
  if (swipeRoot) {
    Object.defineProperty(swipeRoot, 'offsetWidth', {
      configurable: true,
      value: rowWidth,
    })
  }
  mockRect(surface, { left: 40, top: 120, width: rowWidth, height: 44 })
  const startX = 180
  const y = 140
  const pointerId = 1
  pointerDrag(surface, [
    { clientX: startX, clientY: y, pointerId },
    { clientX: startX - 12, clientY: y, pointerId },
    { clientX: startX - distance, clientY: y, pointerId },
  ])
}

async function openFolder(recordCount = 2) {
  fireEvent.click(
    await screen.findByRole('button', {
      name: `${folder.name}の記録（${recordCount}件）`,
    }),
  )
}

async function deleteWithButton(record: PriceRecord) {
  fireEvent.click(
    within(findRecordListItem(record)).getByRole('button', {
      name: '記録を削除',
    }),
  )
  expect(deleteRecord).not.toHaveBeenCalled()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '削除する' }))
  })
}

describe('FoldersPage folder record delete', () => {
  beforeEach(() => {
    ensurePointerCapture()
    window.scrollTo = vi.fn()
    deleteRecord.mockReset()
    renameFolderInPage.mockReset()
    listAllRecords.mockReset().mockResolvedValue([recordA, recordB])
    listRecords.mockReset().mockResolvedValue([recordA, recordB])
    getStoresCached.mockReset().mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
  })

  describe('folder name editing', () => {
    beforeEach(() => {
      useMediaQuery.mockReturnValue(false)
    })

    it('keeps reading edits local until Save and clears without collapsing the field', async () => {
      render(<FoldersPage active />)

      await openFolder()
      fireEvent.click(screen.getByRole('button', { name: '名前変更' }))
      fireEvent.click(screen.getByRole('button', { name: '読み仮名を追加' }))

      const readingInput = screen.getByRole('textbox', {
        name: '読み仮名（任意）',
      }) as HTMLInputElement
      fireEvent.change(readingInput, { target: { value: 'ぎゅうにゅう' } })
      expect(renameFolderInPage).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: '読み仮名を消す' }))
      expect(readingInput.value).toBe('')
      expect(
        screen.getByRole('textbox', { name: '読み仮名（任意）' }),
      ).toBeTruthy()
      expect(renameFolderInPage).not.toHaveBeenCalled()

      fireEvent.change(readingInput, { target: { value: 'ぎゅうにゅう' } })
      fireEvent.click(screen.getByRole('button', { name: '保存する' }))

      await waitFor(() => {
        expect(renameFolderInPage).toHaveBeenCalledWith(
          folder.id,
          folder.name,
          'ぎゅうにゅう',
        )
      })
    })
  })

  describe('desktop (list and detail side by side)', () => {
    beforeEach(() => {
      useMediaQuery.mockReturnValue(true)
    })

    it('shows the first folder without a click and deletes only the confirmed record', async () => {
      deleteRecord.mockResolvedValue(undefined)
      render(<FoldersPage active />)
      await waitFor(() => expect(findRecordListItem(recordA)).toBeTruthy())

      await deleteWithButton(recordA)

      await waitFor(() => expect(deleteRecord).toHaveBeenCalledWith(recordA.id))
      await waitFor(() =>
        expect(queryRecordRow(recordA)).toBeNull(),
      )
      expect(findRecordListItem(recordB)).toBeTruthy()
      expect(
        screen.getByRole('button', { name: `${folder.name}の記録（1件）` }),
      ).toBeTruthy()
    })

    it('keeps the record when the confirmation is cancelled', async () => {
      render(<FoldersPage active />)
      await waitFor(() => expect(findRecordListItem(recordA)).toBeTruthy())

      fireEvent.click(
        within(findRecordListItem(recordA)).getByRole('button', {
          name: '記録を削除',
        }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))

      expect(deleteRecord).not.toHaveBeenCalled()
      expect(findRecordListItem(recordA)).toBeTruthy()
    })

    it('keeps the record and shows an error when delete fails', async () => {
      deleteRecord.mockRejectedValue(new Error('network'))
      render(<FoldersPage active />)
      await waitFor(() => expect(findRecordListItem(recordA)).toBeTruthy())

      await deleteWithButton(recordA)

      expect(
        await screen.findByText(
          '通信に失敗しました。接続を確認してからもう一度お試しください。',
        ),
      ).toBeTruthy()
      expect(findRecordListItem(recordA)).toBeTruthy()
    })

    it('does not resurrect a deleted record after unmount and remount', async () => {
      let serverRecords: PriceRecord[] = [recordA, recordB]
      listAllRecords.mockImplementation(async () => [...serverRecords])
      deleteRecord.mockImplementation(async (id: string) => {
        serverRecords = serverRecords.filter((row) => row.id !== id)
      })

      const first = render(<FoldersPage active />)
      await waitFor(() => expect(findRecordListItem(recordA)).toBeTruthy())
      await deleteWithButton(recordA)
      await waitFor(() =>
        expect(queryRecordRow(recordA)).toBeNull(),
      )
      first.unmount()

      render(<FoldersPage active />)
      await waitFor(() => expect(findRecordListItem(recordB)).toBeTruthy())
      expect(queryRecordRow(recordA)).toBeNull()
    })
  })

  describe('mobile (swipe delete)', () => {
    beforeEach(() => {
      useMediaQuery.mockReturnValue(false)
    })

    it('asks after a left swipe, then removes the record and stays on the folder', async () => {
      deleteRecord.mockResolvedValue(undefined)
      render(<FoldersPage active />)
      await openFolder()

      await act(async () => {
        performLeftSwipe(findSwipeSurface(findRecordListItem(recordB)))
      })

      expect(deleteRecord).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '削除する' }))

      await waitFor(() => expect(deleteRecord).toHaveBeenCalledWith(recordB.id))
      await waitFor(() =>
        expect(queryRecordRow(recordB)).toBeNull(),
      )
      expect(findRecordListItem(recordA)).toBeTruthy()
      expect(screen.getByRole('button', { name: '一覧へ戻る' })).toBeTruthy()
    })

    it('can delete from the edit dialog without knowing the swipe gesture', async () => {
      deleteRecord.mockResolvedValue(undefined)
      render(<FoldersPage active />)
      await openFolder()

      fireEvent.click(
        within(findRecordListItem(recordA)).getByRole('button', {
          name: '編集',
        }),
      )
      fireEvent.click(screen.getByRole('button', { name: '削除' }))
      expect(deleteRecord).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '削除する' }))

      await waitFor(() => expect(deleteRecord).toHaveBeenCalledWith(recordA.id))
    })

    it('keeps the record and shows an error when swipe delete fails', async () => {
      deleteRecord.mockRejectedValue(new Error('network'))
      render(<FoldersPage active />)
      await openFolder()

      await act(async () => {
        performLeftSwipe(findSwipeSurface(findRecordListItem(recordA)))
      })

      expect(deleteRecord).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '削除する' }))

      expect(
        await screen.findByText(
          '通信に失敗しました。接続を確認してからもう一度お試しください。',
        ),
      ).toBeTruthy()
      expect(findRecordListItem(recordA)).toBeTruthy()
    })

    it('goes back from the detail to the list, or to the memo it came from', async () => {
      const uninstall = installBackLayers()
      const depth = () => history.state?.backLayers ?? 0
      const onBackToMemo = vi.fn()
      const page = (request: { id: number; folderId: string } | null) => (
        <FoldersPage
          active
          folderDetailRequest={request}
          onBackToMemo={onBackToMemo}
        />
      )
      const { rerender } = render(page(null))
      await openFolder()
      await waitFor(() => expect(depth()).toBe(1))
      act(() => history.back())
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: '一覧へ戻る' })).toBeNull(),
      )
      expect(onBackToMemo).not.toHaveBeenCalled()

      rerender(page({ id: 1, folderId: folder.id }))
      await screen.findByRole('button', { name: '一覧へ戻る' })
      await waitFor(() => expect(depth()).toBe(1))
      act(() => history.back())
      await waitFor(() => expect(onBackToMemo).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('button', { name: '一覧へ戻る' })).toBeNull()
      uninstall()
    })

    it('asks before deleting a folder swiped in the list', async () => {
      render(<FoldersPage active />)
      const row = await screen.findByRole('button', {
        name: `${folder.name}の記録（2件）`,
      })
      const li = row.closest('li')
      if (!li) throw new Error('folder row not found')

      await act(async () => {
        performLeftSwipe(findSwipeSurface(li))
      })

      expect(removeFolder).not.toHaveBeenCalled()
      expect(
        screen.getByRole('alertdialog', { name: '品目を削除しますか？' }),
      ).toBeTruthy()
    })
  })
})
