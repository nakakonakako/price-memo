// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const rpc = vi.fn()
const getCurrentAuthUserId = vi.fn()
const invalidateStoresCache = vi.fn()
const resetCatalogSync = vi.fn()
const useAuth = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}))
vi.mock('@/lib/authIdentity', () => ({
  getCurrentAuthUserId: () => getCurrentAuthUserId(),
}))
vi.mock('@/features/stores/api/storesCache', () => ({
  invalidateStoresCache: () => invalidateStoresCache(),
}))
vi.mock('@/lib/catalogSync', () => ({
  resetCatalogSync: () => resetCatalogSync(),
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => useAuth() }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => true }))
vi.mock('@/components/DialogShell', () => ({
  DialogShell: ({
    open,
    title,
    children,
  }: {
    open: boolean
    title: string
    children: React.ReactNode
  }) => open ? (
    <div role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </div>
  ) : null,
}))

import { DataDeletionDialog } from './DataDeletionDialog'

describe('DataDeletionDialog', () => {
  beforeEach(() => {
    rpc.mockReset()
    getCurrentAuthUserId.mockReset().mockReturnValue('user-a')
    invalidateStoresCache.mockReset()
    resetCatalogSync.mockReset()
    useAuth.mockReset().mockReturnValue({ session: { user: { id: 'user-a' } } })
  })

  afterEach(() => cleanup())

  it('explains what is deleted without internal names and asks before calling the RPC', () => {
    render(
      <DataDeletionDialog open onClose={vi.fn()} onDataDeleted={vi.fn()} />,
    )

    expect(
      screen.getByText(
        'フォルダ、価格の記録、買い物メモ、店の名前をすべて削除します。アカウントは残り、そのまま使えます。',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/price_folders|price-memo/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'データを削除する' }))
    expect(screen.getByText(/元に戻せません/)).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByText(/元に戻せません/)).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('requires confirmation, resets caches, and delegates success notification', async () => {
    let resolveRpc: ((value: { error: null }) => void) | undefined
    rpc.mockImplementation(() => new Promise((resolve) => { resolveRpc = resolve }))
    const onDataDeleted = vi.fn()
    render(<DataDeletionDialog open onClose={vi.fn()} onDataDeleted={onDataDeleted} />)

    fireEvent.click(screen.getByRole('button', { name: 'データを削除する' }))
    const confirm = await screen.findByRole('button', { name: '削除する' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('delete_my_price_memo_data')
    expect((confirm as HTMLButtonElement).disabled).toBe(true)

    await act(async () => resolveRpc?.({ error: null }))

    await waitFor(() => expect(onDataDeleted).toHaveBeenCalledTimes(1))
    expect(invalidateStoresCache).toHaveBeenCalledOnce()
    expect(resetCatalogSync).toHaveBeenCalledOnce()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows an error without resetting state or reporting success', async () => {
    rpc.mockResolvedValue({ error: { message: 'database failure' } })
    const onDataDeleted = vi.fn()
    render(<DataDeletionDialog open onClose={vi.fn()} onDataDeleted={onDataDeleted} />)

    fireEvent.click(screen.getByRole('button', { name: 'データを削除する' }))
    fireEvent.click(await screen.findByRole('button', { name: '削除する' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(onDataDeleted).not.toHaveBeenCalled()
    expect(invalidateStoresCache).not.toHaveBeenCalled()
    expect(resetCatalogSync).not.toHaveBeenCalled()
  })

  it('does not report the old request as successful after an account switch', async () => {
    let resolveRpc: ((value: { error: null }) => void) | undefined
    rpc.mockImplementation(() => new Promise((resolve) => { resolveRpc = resolve }))
    const onDataDeleted = vi.fn()
    render(<DataDeletionDialog open onClose={vi.fn()} onDataDeleted={onDataDeleted} />)

    fireEvent.click(screen.getByRole('button', { name: 'データを削除する' }))
    fireEvent.click(await screen.findByRole('button', { name: '削除する' }))
    getCurrentAuthUserId.mockReturnValue('user-b')
    await act(async () => resolveRpc?.({ error: null }))

    expect(onDataDeleted).not.toHaveBeenCalled()
    expect(invalidateStoresCache).not.toHaveBeenCalled()
    expect(resetCatalogSync).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
