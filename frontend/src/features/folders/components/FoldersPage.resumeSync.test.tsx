// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import {
  applyAuthIdentity,
  resetAuthIdentityForTests,
} from '@/lib/authIdentity'
import {
  installResumeSyncListeners,
  resetResumeSyncForTests,
  triggerResumeSyncForTests,
} from '@/lib/resumeSync'
import {
  requestExternalSync,
  resetExternalSyncForTests,
} from '@/lib/externalSync'
import type { PriceRecord } from '@/features/records/types'

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
}))

vi.mock('@/components/trash/TrashDragProvider', () => ({
  TrashDragProvider: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  MemoTrashZone: () => null,
}))

vi.mock('@/features/trends/components/FolderTrendPanel', () => ({
  FolderTrendPanel: () => null,
}))

const listFolders = vi.fn()
const listRecords = vi.fn()
const listAllRecords = vi.fn()
const getStoresCached = vi.fn()

vi.mock('../api/foldersApi', () => ({
  createFolder: vi.fn(),
  deleteFolder: vi.fn(),
  listFolders: () => listFolders(),
  renameFolder: vi.fn(),
  reorderFolders: vi.fn(),
}))

vi.mock('@/features/records/api/recordsApi', () => ({
  createRecord: vi.fn(),
  deleteRecord: vi.fn(),
  listAllRecords: () => listAllRecords(),
  listRecords: (folderId: string) => listRecords(folderId),
  updateRecord: vi.fn(),
}))

vi.mock('@/features/stores/api/storesApi', () => ({
  createStore: vi.fn(),
  deleteStore: vi.fn(),
  getStoresCached: (opts?: { force?: boolean }) => getStoresCached(opts),
  getStoresCacheEpoch: () => 0,
  peekStoresCache: () => [],
  removeFromStoresCache: vi.fn(),
  renameStore: vi.fn(),
  setStoresCache: vi.fn(),
  upsertStoresCache: vi.fn(),
}))

import { FoldersPage } from './FoldersPage'

const folderA = {
  id: 'folder-a',
  user_id: 'user-a',
  name: 'A',
  sort_order: 0,
  created_at: '2026-01-01T00:00:00Z',
}

function recordRow(id: string, note: string): PriceRecord {
  return {
    id,
    user_id: 'user-a',
    folder_id: 'folder-a',
    store_name: 'store',
    price: 100,
    amount: 1,
    unit: 'g',
    recorded_at: '2026-01-01',
    note,
    receipt_item_id: null,
    label_image_path: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('FoldersPage resume sync', () => {
  let teardownResume: () => void

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('scrollTo', vi.fn())
    resetAuthIdentityForTests()
    resetResumeSyncForTests()
    resetExternalSyncForTests()
    teardownResume = installResumeSyncListeners()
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

    listFolders.mockReset()
    listRecords.mockReset()
    listAllRecords.mockReset()
    getStoresCached.mockReset()

    listFolders.mockResolvedValue([folderA])
    listAllRecords.mockResolvedValue([])
    getStoresCached.mockResolvedValue([])
  })

  afterEach(() => {
    teardownResume()
    cleanup()
    resetAuthIdentityForTests()
    resetResumeSyncForTests()
    resetExternalSyncForTests()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shows folders on the first tab mount under StrictMode without a focus change', async () => {
    render(
      <StrictMode>
        <FoldersPage active />
      </StrictMode>,
    )

    await waitFor(() => expect(screen.getByText('A')).toBeTruthy())
    expect(listFolders).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('読み込み中...')).toBeNull()
  })

  it('does not apply a stale per-folder fetch after resume refresh', async () => {
    let releaseInitialAll: () => void = () => {}
    const initialAllGate = new Promise<PriceRecord[]>((resolve) => {
      releaseInitialAll = () => resolve([recordRow('initial', 'initial-note')])
    })
    listAllRecords.mockImplementation(() => initialAllGate)

    let releaseStale: () => void = () => {}
    const staleGate = new Promise<PriceRecord[]>((resolve) => {
      releaseStale = () => resolve([recordRow('stale', 'stale-marker')])
    })
    listRecords.mockImplementation(() => staleGate)

    render(<FoldersPage active />)
    await waitFor(() => expect(listFolders).toHaveBeenCalled())

    const countButton = screen.getByRole('button', { name: 'Aの記録' })
    fireEvent.click(countButton)

    listAllRecords.mockResolvedValue([recordRow('fresh', 'fresh-marker')])
    act(() => {
      triggerResumeSyncForTests()
      vi.runAllTimers()
    })

    await waitFor(() => expect(listAllRecords).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByText('fresh-marker')).toBeTruthy())

    await act(async () => {
      releaseStale()
      await staleGate
      releaseInitialAll()
      await initialAllGate
      await Promise.resolve()
    })

    expect(screen.queryByText('stale-marker')).toBeNull()
    expect(screen.getByText('fresh-marker')).toBeTruthy()
  })

  it('refreshes the visible folder record snapshot on an external record change', async () => {
    listAllRecords.mockResolvedValue([recordRow('initial', 'before')])
    render(<FoldersPage active />)
    await waitFor(() => expect(listAllRecords).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Aの記録（1件）' }))
    await waitFor(() => expect(screen.getByText('before')).toBeTruthy())
    listAllRecords.mockResolvedValue([recordRow('fresh', 'after')])

    await act(async () => {
      requestExternalSync(['price_records'])
      await vi.advanceTimersByTimeAsync(50)
    })

    await waitFor(() => {
      expect(listAllRecords).toHaveBeenCalledTimes(2)
      expect(screen.getByText('after')).toBeTruthy()
    })
    expect(screen.queryByText('before')).toBeNull()
  })

  it('clears all-records loading when resume listAllRecords fails after invalidating the initial fetch', async () => {
    let releaseInitialAll: () => void = () => {}
    const initialAllGate = new Promise<PriceRecord[]>((resolve) => {
      releaseInitialAll = () =>
        resolve([recordRow('stale-initial', 'stale-initial-marker')])
    })
    listAllRecords.mockImplementation(() => initialAllGate)

    render(<FoldersPage active />)
    await waitFor(() => expect(listFolders).toHaveBeenCalled())

    const isSortedByName = () =>
      screen
        .getByRole('button', { name: '名前順' })
        .getAttribute('aria-pressed') === 'true'
    fireEvent.click(screen.getByRole('button', { name: '名前順' }))
    expect(isSortedByName()).toBe(true)

    // 全件取得の失敗で、開いているフォルダの古い応答も破棄される
    let releaseStaleFolder: () => void = () => {}
    const staleFolderGate = new Promise<PriceRecord[]>((resolve) => {
      releaseStaleFolder = () =>
        resolve([recordRow('stale-folder', 'stale-folder-marker')])
    })
    listRecords.mockImplementationOnce(() => staleFolderGate)
    fireEvent.click(screen.getByText('A'))
    await waitFor(() =>
      expect(screen.getByText('中身を読み込み中...')).toBeTruthy(),
    )

    listAllRecords.mockRejectedValueOnce(new Error('resume list failed'))
    act(() => {
      triggerResumeSyncForTests()
      vi.runAllTimers()
    })
    await waitFor(() => expect(listAllRecords).toHaveBeenCalledTimes(2))

    listRecords.mockResolvedValueOnce([
      {
        ...recordRow('fresh-folder', 'note'),
        store_name: 'fresh-folder-marker',
      },
    ])
    await act(async () => {
      releaseStaleFolder()
      await staleFolderGate
      await Promise.resolve()
    })
    await waitFor(() => expect(listRecords).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByText(/fresh-folder-marker/)).toBeTruthy(),
    )

    await act(async () => {
      releaseInitialAll()
      await initialAllGate
      await Promise.resolve()
    })

    expect(screen.queryByText('stale-initial-marker')).toBeNull()
    expect(screen.queryByText('stale-folder-marker')).toBeNull()
    expect(screen.getByText(/fresh-folder-marker/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }))
    expect(isSortedByName()).toBe(true)
  })
})
