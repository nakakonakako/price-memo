import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from } }))
vi.mock('@/features/stores/api/storesCache', () => ({ ensureStore: vi.fn() }))
vi.mock('@/lib/catalogSync', () => ({ bumpRecordsRevision: vi.fn() }))
import { listAllRecords, listRecordsForFolders } from './recordsApi'

/** 1回に1000件までしか返さないサーバー */
function serve(total: number) {
  const rows = Array.from({ length: total }, (_, i) => ({
    id: `r${i}`,
    price: '100',
    amount: '2',
  }))
  const query = {
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(async (start: number, end: number) => ({
      data: rows.slice(start, Math.min(end + 1, start + 1000)),
      error: null,
    })),
  }
  from.mockReturnValue({ select: () => query })
  return query
}

describe('listing more records than one response can hold', () => {
  beforeEach(() => from.mockReset())

  it('reads every page', async () => {
    const query = serve(2345)
    const records = await listAllRecords()
    expect(records).toHaveLength(2345)
    expect(records[2344]).toMatchObject({ id: 'r2344', price: 100, amount: 2 })
    expect(query.range).toHaveBeenCalledTimes(3)
  })

  it('asks once when everything fits, and not at all without folders', async () => {
    const query = serve(3)
    expect(await listRecordsForFolders(['a', 'b', 'a'])).toHaveLength(3)
    expect(query.in).toHaveBeenCalledWith('folder_id', ['a', 'b'])
    expect(query.range).toHaveBeenCalledTimes(1)

    expect(await listRecordsForFolders([])).toEqual([])
    expect(query.range).toHaveBeenCalledTimes(1)
  })

  it('does not return a partial list when a later page fails', async () => {
    const query = serve(1500)
    query.range.mockResolvedValueOnce({
      data: Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}` })),
      error: null,
    } as never)
    query.range.mockResolvedValueOnce({
      data: null,
      error: new Error('network'),
    } as never)
    await expect(listAllRecords()).rejects.toThrow('network')
  })
})
