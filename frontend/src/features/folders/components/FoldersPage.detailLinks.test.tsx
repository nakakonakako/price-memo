// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { PriceRecord } from '@/features/records/types'

const { folders, stores, listAllRecords } = vi.hoisted(() => {
  const createdAt = '2026-01-01T00:00:00Z'
  const folder = (id: string, name: string) => ({
    id,
    user_id: 'user-1',
    name,
    reading: null,
    sort_order: 0,
    created_at: createdAt,
  })
  return {
    folders: [folder('milk', '牛乳'), folder('egg', '卵')],
    stores: [
      { id: 's1', user_id: 'user-1', name: '店A', created_at: createdAt },
    ],
    listAllRecords: vi.fn(),
  }
})

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => query.includes('min-width'),
}))

type PanelProps = {
  selection?: { recordId: string | null; onChange: (id: string | null) => void }
}
vi.mock('@/features/trends/components/FolderTrendPanel', () => ({
  FolderTrendPanel: ({ selection }: PanelProps) => (
    <div>
      <output>{selection?.recordId ?? 'なし'}</output>
      <button type="button" onClick={() => selection?.onChange('milk-old')}>
        古い点
      </button>
    </div>
  ),
}))

vi.mock('@/components/ScrollToTopButton', () => ({
  ScrollToTopButton: () => null,
}))

vi.mock('../hooks/useFolders', () => ({
  useFolders: () => ({
    folders,
    isLoading: false,
    isMutating: false,
    error: null,
    create: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

vi.mock('@/features/records/api/recordsApi', () => ({
  createRecord: vi.fn(),
  deleteRecord: vi.fn(),
  listAllRecords: () => listAllRecords(),
  listRecords: vi.fn().mockResolvedValue([]),
  updateRecord: vi.fn(),
}))

vi.mock('@/features/stores/api/storesApi', () => ({
  createStore: vi.fn(),
  deleteStore: vi.fn(),
  getStoresCached: () => Promise.resolve(stores),
  getStoresCacheEpoch: () => 0,
  peekStoresCache: () => stores,
  removeFromStoresCache: vi.fn(),
  renameStore: vi.fn(),
  setStoresCache: vi.fn(),
  upsertStoresCache: vi.fn(),
}))

import { FoldersPage } from './FoldersPage'

function record(id: string, folderId: string, date: string): PriceRecord {
  return {
    id,
    user_id: 'user-1',
    folder_id: folderId,
    recorded_at: date,
    store_name: '店A',
    price: 200,
    amount: 10,
    unit: '個',
    note: null,
    receipt_item_id: null,
    label_image_path: null,
    sort_order: 0,
    created_at: `${date}T00:00:00Z`,
    updated_at: `${date}T00:00:00Z`,
  }
}

const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-record-id="${id}"]`)

describe('FoldersPage detail on wide screens', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('CSS', { escape: (value: string) => value })
    listAllRecords.mockResolvedValue([
      record('milk-new', 'milk', '2026-02-01'),
      record('milk-old', 'milk', '2025-01-01'),
      record('egg-1', 'egg', '2026-01-15'),
    ])
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shares the selected record between the chart and the list', async () => {
    render(<FoldersPage />)
    fireEvent.click(screen.getByRole('button', { name: /^牛乳の記録/ }))
    fireEvent.click(await screen.findByRole('button', { name: /推移を見る/ }))
    fireEvent.click(await screen.findByRole('button', { name: '古い点' }))

    expect(rowOf('milk-old')?.dataset.focused).toBe('true')
    expect(rowOf('milk-new')?.dataset.focused).toBe('false')

    fireEvent.mouseEnter(rowOf('milk-new')!)
    expect(screen.getByRole('status').textContent).toBe('milk-new')
    expect(rowOf('milk-old')?.dataset.focused).toBe('false')
  })

  it('keeps the chart closed until it is asked for', async () => {
    render(<FoldersPage />)
    const button = await screen.findByRole('button', { name: /推移を見る/ })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: '古い点' })).toBeNull()

    fireEvent.click(button)
    expect(await screen.findByRole('button', { name: '古い点' })).toBeTruthy()
    fireEvent.click(button)
    expect(screen.queryByRole('button', { name: '古い点' })).toBeNull()
  })

  it('narrows the records of an item to one store while the chart is closed', async () => {
    listAllRecords.mockResolvedValue([
      record('milk-new', 'milk', '2026-02-01'),
      { ...record('milk-b', 'milk', '2026-01-01'), store_name: '店B' },
    ])
    render(<FoldersPage />)
    fireEvent.click(screen.getByRole('button', { name: /^牛乳の記録/ }))
    const table = await screen.findByRole('region', { name: '店別の単価' })
    fireEvent.click(within(table).getByRole('button', { name: '店B' }))
    expect(rowOf('milk-b')).toBeTruthy()
    expect(rowOf('milk-new')).toBeNull()

    // 開いている間は一覧を絞らず、閉じたら全件に戻る
    const toggle = screen.getByRole('button', { name: /推移を/ })
    fireEvent.click(toggle)
    expect(rowOf('milk-new')).toBeTruthy()
    fireEvent.click(toggle)
    expect(rowOf('milk-new')).toBeTruthy()
  })

  it('narrows the records of a store to one item and back', async () => {
    render(<FoldersPage />)
    fireEvent.click(screen.getByRole('button', { name: '店' }))
    const table = await screen.findByRole('region', { name: '品目別の単価' })
    await waitFor(() => expect(rowOf('milk-new')).toBeTruthy())

    fireEvent.click(within(table).getByRole('button', { name: /^卵/ }))
    expect(rowOf('egg-1')).toBeTruthy()
    expect(rowOf('milk-new')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'すべて表示' }))
    expect(rowOf('milk-new')).toBeTruthy()
  })
})
