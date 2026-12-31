// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { applyAuthIdentity, resetAuthIdentityForTests } from '@/lib/authIdentity'
import { bumpRecordsRevision, resetCatalogSync } from '@/lib/catalogSync'
import type { PriceRecord } from '@/features/records/types'

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  LineChart: ({ data }: { data: unknown[] }) => (
    <div data-testid="points">{data.length}</div>
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Line: () => null,
}))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const listRecords = vi.fn()
vi.mock('@/features/records/api/recordsApi', () => ({
  listRecords: (folderId: string) => listRecords(folderId),
}))

import { FolderTrendPanel } from './FolderTrendPanel'

function record(id: string, store: string, unit: string): PriceRecord {
  return {
    id,
    user_id: 'user-a',
    folder_id: 'folder-a',
    store_name: store,
    price: 100,
    amount: 10,
    unit,
    recorded_at: '2026-01-01',
    note: null,
    receipt_item_id: null,
    label_image_path: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

const points = () => screen.queryByTestId('points')?.textContent ?? null

describe('FolderTrendPanel', () => {
  beforeEach(() => {
    resetAuthIdentityForTests()
    resetCatalogSync()
    listRecords.mockReset()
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
    cleanup()
    resetAuthIdentityForTests()
  })

  it('draws the first record right away, whatever its unit', () => {
    const { rerender } = render(
      <FolderTrendPanel folderId="folder-a" records={[]} />,
    )
    expect(points()).toBeNull()
    rerender(
      <FolderTrendPanel
        folderId="folder-a"
        records={[record('1', '店A', '個')]}
      />,
    )
    expect(points()).toBe('1')
  })

  it('opens with the store that was already selected', () => {
    render(
      <FolderTrendPanel
        folderId="folder-a"
        records={[
          record('1', '店A', 'g'),
          record('2', '店A', 'g'),
          record('3', '店B', 'g'),
        ]}
        initialStore={{ name: '店B', unit: 'g' }}
      />,
    )
    expect(points()).toBe('1')
  })

  it('shows a just-added record that the store filter or the unit would hide', () => {
    const base = [
      record('1', '店A', 'g'),
      record('2', '店A', 'g'),
      record('3', '店B', 'g'),
    ]
    const { rerender } = render(
      <FolderTrendPanel folderId="folder-a" records={base} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '店A' }))
    expect(points()).toBe('2')

    const other = record('4', '店B', 'g')
    rerender(
      <FolderTrendPanel
        folderId="folder-a"
        records={[other, ...base]}
        revealRecord={other}
      />,
    )
    expect(points()).toBe('4')

    const piece = record('5', '店B', '個')
    rerender(
      <FolderTrendPanel
        folderId="folder-a"
        records={[piece, other, ...base]}
        revealRecord={piece}
      />,
    )
    expect(points()).toBe('1')
  })

  it('refetches when records changed while the tab was hidden', async () => {
    listRecords.mockResolvedValueOnce([record('1', '店A', 'g')])
    const { rerender } = render(
      <FolderTrendPanel folderId="folder-a" resumeSyncActive />,
    )
    await waitFor(() => expect(points()).toBe('1'))

    rerender(<FolderTrendPanel folderId="folder-a" resumeSyncActive={false} />)
    bumpRecordsRevision()
    listRecords.mockResolvedValueOnce([
      record('1', '店A', 'g'),
      record('2', '店A', 'g'),
    ])
    rerender(<FolderTrendPanel folderId="folder-a" resumeSyncActive />)
    await waitFor(() => expect(points()).toBe('2'))
    expect(listRecords).toHaveBeenCalledTimes(2)
  })
})
