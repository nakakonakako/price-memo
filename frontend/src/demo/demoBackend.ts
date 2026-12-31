import type { DemoFetch } from './demoMode'
import { createSampleTables, type DemoTables } from './sampleData'

type Row = Record<string, unknown>
type Tables = Record<keyof DemoTables, Row[]>

/** データベースの一意制約と同じ組み合わせ（user_id はデモでは1人分） */
const UNIQUE_COLUMN: Partial<Record<keyof DemoTables, string>> = {
  price_folders: 'name',
  price_stores: 'name',
  price_memo_items: 'folder_id',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const noContent = () => new Response(null, { status: 204 })

const failure = (status: number, code: string, message: string) =>
  json({ code, message, details: null, hint: null }, status)

const compare = (a: unknown, b: unknown): number =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), 'ja')

/** 画面が使う絞り込み（eq と in）だけを扱う。知らない条件は黙って無視しない */
const createFilter = (params: URLSearchParams) => {
  const conditions = [...params]
    .filter(([key]) => !['select', 'order', 'limit', 'offset', 'columns'].includes(key))
    .map(([column, condition]) => {
      if (condition.startsWith('eq.')) {
        return { column, values: [condition.slice(3)] }
      }
      const list = /^in\.\((.*)\)$/.exec(condition)
      if (list) return { column, values: list[1].split(',') }
      throw new Error(`Unsupported filter in the demo: ${column}=${condition}`)
    })
  return (row: Row) =>
    conditions.every(({ column, values }) =>
      values.includes(String(row[column])),
    )
}

const sortRows = (rows: Row[], order: string | null): Row[] => {
  if (!order) return rows
  const keys = order.split(',').map((key) => key.split('.'))
  return [...rows].sort((a, b) => {
    for (const [column, direction] of keys) {
      const result = compare(a[column], b[column])
      if (result !== 0) return direction === 'desc' ? -result : result
    }
    return 0
  })
}

const violatesUnique = (tables: Tables, table: keyof DemoTables, row: Row) => {
  const column = UNIQUE_COLUMN[table]
  return (
    column !== undefined &&
    tables[table].some(
      (other) => other.id !== row.id && other[column] === row[column],
    )
  )
}

const uniqueFailure = (table: keyof DemoTables) =>
  failure(
    409,
    '23505',
    `duplicate key value violates unique constraint "${table}_user_id_name_key"`,
  )

const respondToTable = (
  tables: Tables,
  table: keyof DemoTables,
  method: string,
  params: URLSearchParams,
  body: unknown,
  single: boolean,
): Response => {
  /** 買い物メモの行には、画面が一緒に読むフォルダを付ける */
  const reply = (rows: Row[], status = 200) => {
    const found =
      table === 'price_memo_items'
        ? rows.map((row) => ({
            ...row,
            folder: tables.price_folders.find((f) => f.id === row.folder_id),
          }))
        : rows
    if (!single) return json(found, status)
    return found.length === 1
      ? json(found[0], status)
      : failure(406, 'PGRST116', 'The result contains 0 rows')
  }
  const matches = createFilter(params)

  switch (method) {
    case 'GET': {
      const rows = sortRows(tables[table].filter(matches), params.get('order'))
      const offset = Number(params.get('offset') ?? 0)
      const limit = params.get('limit')
      return reply(
        rows.slice(offset, limit ? offset + Number(limit) : undefined),
      )
    }
    case 'POST': {
      const now = new Date().toISOString()
      const row: Row = {
        ...(body as Row),
        id: `demo-${crypto.randomUUID()}`,
        created_at: now,
        ...(table === 'price_folders' || table === 'price_records'
          ? { updated_at: now }
          : {}),
      }
      if (violatesUnique(tables, table, row)) return uniqueFailure(table)
      if (
        'folder_id' in row &&
        !tables.price_folders.some((folder) => folder.id === row.folder_id)
      ) {
        return failure(
          409,
          '23503',
          `insert on table "${table}" violates foreign key constraint on folder_id`,
        )
      }
      tables[table].push(row)
      return reply([row], 201)
    }
    case 'PATCH': {
      const updated = tables[table]
        .filter(matches)
        .map((row) => ({ ...row, ...(body as Row) }))
      if (updated.some((row) => violatesUnique(tables, table, row))) {
        return uniqueFailure(table)
      }
      const byId = new Map(updated.map((row) => [row.id, row]))
      tables[table] = tables[table].map((row) => byId.get(row.id) ?? row)
      return reply(updated)
    }
    case 'DELETE': {
      const deleted = tables[table].filter(matches)
      const ids = new Set(deleted.map((row) => row.id))
      const response = reply(deleted)
      tables[table] = tables[table].filter((row) => !ids.has(row.id))
      if (table === 'price_folders') {
        // フォルダを消すと、その記録と買い物メモの行も消える
        const isKept = (row: Row) => !ids.has(row.folder_id)
        tables.price_records = tables.price_records.filter(isKept)
        tables.price_memo_items = tables.price_memo_items.filter(isKept)
      }
      return response
    }
    default:
      return failure(405, 'demo', 'Not available in the demo')
  }
}

const respondToRpc = (tables: Tables, name: string, body: unknown): Response => {
  switch (name) {
    case 'rename_price_store': {
      const { p_store_id, p_name } = body as {
        p_store_id: string
        p_name: string
      }
      const store = tables.price_stores.find((row) => row.id === p_store_id)
      if (!store) return failure(400, 'P0002', 'store not found')
      const renamed = { ...store, name: p_name }
      if (violatesUnique(tables, 'price_stores', renamed)) {
        return uniqueFailure('price_stores')
      }
      tables.price_stores = tables.price_stores.map((row) =>
        row.id === p_store_id ? renamed : row,
      )
      tables.price_records = tables.price_records.map((row) =>
        row.store_name === store.name ? { ...row, store_name: p_name } : row,
      )
      return json(renamed)
    }
    case 'reorder_price_memo_items': {
      const { p_expected_folder_ids, p_folder_ids } = body as {
        p_expected_folder_ids: string[]
        p_folder_ids: string[]
      }
      const current = sortRows(
        tables.price_memo_items,
        'sort_order.asc,created_at.asc,id.asc',
      ).map((row) => row.folder_id)
      if (current.join() !== p_expected_folder_ids.join()) {
        return failure(400, 'PM001', 'memo order is stale')
      }
      tables.price_memo_items = tables.price_memo_items.map((row) => ({
        ...row,
        sort_order: p_folder_ids.indexOf(String(row.folder_id)),
      }))
      return noContent()
    }
    case 'delete_my_price_memo_data':
    case 'delete_my_account':
      tables.price_folders = []
      tables.price_records = []
      tables.price_stores = []
      tables.price_memo_items = []
      return noContent()
    default:
      return failure(404, 'demo', 'Not available in the demo')
  }
}

/** 画面が使う範囲の Supabase に、ブラウザのメモリーだけで応答する */
export const createDemoFetch = (today = new Date()): DemoFetch => {
  const sample = createSampleTables(today)
  const tables: Tables = {
    price_folders: sample.price_folders.map((row) => ({ ...row })),
    price_records: sample.price_records.map((row) => ({ ...row })),
    price_stores: sample.price_stores.map((row) => ({ ...row })),
    price_memo_items: sample.price_memo_items.map((row) => ({ ...row })),
  }

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    // 別のタブのログイン状態の更新はデモと関係がないので、そのまま通す
    if (url.pathname.startsWith('/auth/v1/')) return fetch(input, init)

    const path = url.pathname.replace('/rest/v1/', '')
    const body: unknown =
      typeof init?.body === 'string' && init.body
        ? JSON.parse(init.body)
        : undefined
    if (path.startsWith('rpc/')) {
      return respondToRpc(tables, path.slice('rpc/'.length), body)
    }
    if (!(path in tables)) {
      return failure(404, 'demo', 'Not available in the demo')
    }
    const accept = new Headers(init?.headers).get('Accept') ?? ''
    return respondToTable(
      tables,
      path as keyof DemoTables,
      init?.method ?? 'GET',
      url.searchParams,
      body,
      accept.includes('vnd.pgrst.object'),
    )
  }
}
