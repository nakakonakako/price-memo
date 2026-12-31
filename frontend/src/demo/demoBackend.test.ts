import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFolder,
  deleteFolder,
  listFolders,
  renameFolder,
} from '@/features/folders/api/foldersApi'
import {
  addMemoItem,
  isMemoReorderStaleError,
  listMemoItems,
  removeMemoItem,
  reorderMemoItems,
} from '@/features/memo/api/memoApi'
import {
  createRecord,
  deleteRecord,
  listAllRecords,
  listRecords,
  listRecordsForFolders,
  updateRecord,
} from '@/features/records/api/recordsApi'
import {
  deleteStore,
  listStores,
  renameStore,
} from '@/features/stores/api/storesApi'
import { isMissingTargetError } from '@/lib/appError'
import {
  applyAuthIdentity,
  resetAuthIdentityForTests,
} from '@/lib/authIdentity'
import { supabase } from '@/lib/supabase'
import { toUserMessage } from '@/lib/userError'
import { createDemoFetch } from './demoBackend'
import { getDemoFetch, setDemoFetch } from './demoMode'
import { DEMO_SESSION } from './demoSession'
import { createSampleTables } from './sampleData'

vi.mock('@/lib/supabase', () => ({
  supabase: createClient('http://demo.invalid', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const demoFetch = getDemoFetch()
        if (!demoFetch) throw new Error('The demo is not running')
        return demoFetch(input, init)
      },
    },
  }),
}))

const networkFetch = vi.fn()

describe('demo backend, through the same API functions as the app', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', networkFetch)
    setDemoFetch(createDemoFetch())
    applyAuthIdentity(DEMO_SESSION)
  })
  afterEach(() => {
    expect(networkFetch).not.toHaveBeenCalled()
    setDemoFetch(null)
    resetAuthIdentityForTests()
    vi.unstubAllGlobals()
  })

  it('has recent sample records and none in the future, whatever the date', () => {
    for (const today of [new Date(2026, 0, 1), new Date(2028, 1, 29)]) {
      const { price_records, price_stores } = createSampleTables(today)
      const dates = price_records.map((row) => new Date(row.recorded_at))
      expect(dates.every((date) => date <= today)).toBe(true)
      const names = new Set(price_stores.map((store) => store.name))
      expect(price_records.every((row) => names.has(row.store_name))).toBe(true)
    }
  })

  it('adds, renames, and deletes a folder together with its records and memo item', async () => {
    const folder = await createFolder('豆腐', 'とうふ')
    expect(folder.sort_order).toBe((await listFolders()).length - 1)
    const record = await createRecord({
      folder_id: folder.id,
      recorded_at: '2026-01-02',
      store_name: '新しい店',
      price: 98,
      amount: 300,
      unit: 'g',
    })
    // 記録に使った新しい店は、店の一覧にも入る
    expect((await listStores()).some((s) => s.name === '新しい店')).toBe(true)
    expect(await addMemoItem(folder.id)).toMatchObject({ folder })
    expect((await listMemoItems())[0].folder_id).toBe(folder.id)

    expect((await renameFolder(folder.id, '絹豆腐', null)).name).toBe('絹豆腐')
    expect((await updateRecord(record.id, { ...record, price: 88 })).price).toBe(
      88,
    )
    expect(await listRecords(folder.id)).toHaveLength(1)

    await deleteFolder(folder.id)
    expect(await listRecordsForFolders([folder.id])).toEqual([])
    expect(
      (await listMemoItems()).some((item) => item.folder_id === folder.id),
    ).toBe(false)
  })

  it('reports a duplicate name and a missing target like the database does', async () => {
    const duplicate = await createFolder('牛乳').catch((err: unknown) => err)
    expect(toUserMessage(duplicate)).toContain('同じ名前のフォルダ')
    const [first, second] = await listStores()
    const sameStore = await renameStore(first.id, second.name).catch(
      (err: unknown) => err,
    )
    expect(toUserMessage(sameStore)).toContain('同じ名前の店')

    const [record] = await listAllRecords()
    await deleteRecord(record.id)
    const missing = await deleteRecord(record.id).catch((err: unknown) => err)
    expect(isMissingTargetError(missing)).toBe(true)
  })

  it('renames a store in its records, and keeps the records when it is deleted', async () => {
    const [store] = await listStores()
    const before = (await listAllRecords()).filter(
      (row) => row.store_name === store.name,
    )
    await renameStore(store.id, '新しい店名')
    await deleteStore(store.id)
    const after = (await listAllRecords()).filter(
      (row) => row.store_name === '新しい店名',
    )
    expect(before.length).toBeGreaterThan(0)
    expect(after).toHaveLength(before.length)
  })

  it('reorders and removes memo items, and rejects a stale order', async () => {
    const ids = (await listMemoItems()).map((item) => item.folder_id)
    const reversed = [...ids].reverse()
    await reorderMemoItems(ids, reversed)
    expect((await listMemoItems()).map((item) => item.folder_id)).toEqual(
      reversed,
    )
    const stale = await reorderMemoItems(ids, reversed).catch(
      (err: unknown) => err,
    )
    expect(isMemoReorderStaleError(stale)).toBe(true)

    await removeMemoItem(ids[0])
    expect(await listMemoItems()).toHaveLength(ids.length - 1)
  })

  it('deletes everything, and starts from the sample again next time', async () => {
    const { error } = await supabase.rpc('delete_my_price_memo_data')
    expect(error).toBeNull()
    expect(await listFolders()).toEqual([])
    expect(await listAllRecords()).toEqual([])
    expect(await listStores()).toEqual([])
    expect(await listMemoItems()).toEqual([])

    setDemoFetch(createDemoFetch())
    expect((await listFolders()).length).toBeGreaterThan(0)
  })
})
