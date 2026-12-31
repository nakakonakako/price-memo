import type { PriceFolder } from '@/features/folders/types'
import type { PriceRecord } from '@/features/records/types'
import type { PriceStore } from '@/features/stores/types'
import { DEMO_SESSION } from './demoSession'

export interface MemoItemRow {
  id: string
  user_id: string
  folder_id: string
  sort_order: number
  created_at: string
}

export interface DemoTables {
  price_folders: PriceFolder[]
  price_records: PriceRecord[]
  price_stores: PriceStore[]
  price_memo_items: MemoItemRow[]
}

type SampleRecord = [
  daysAgo: number,
  store: string,
  price: number,
  amount: number,
  note?: string,
]

interface SampleFolder {
  name: string
  reading?: string
  unit: string
  /** 買い物メモに載せるか */
  onMemo?: boolean
  records: SampleRecord[]
}

const SAKURA = 'さくらマート'
const GENKI = '元気市場'
const MIDORI = 'みどり薬局'

// 並びは買い物メモに出す順
const FOLDERS: SampleFolder[] = [
  {
    name: '鶏むね肉',
    reading: 'とりむねにく',
    unit: 'g',
    onMemo: true,
    records: [
      [5, SAKURA, 398, 480],
      [19, GENKI, 1180, 2000, '冷凍'],
      [33, SAKURA, 356, 520, '夕方の値引き'],
      [54, SAKURA, 412, 505],
      [78, GENKI, 1240, 2000, '冷凍'],
      [101, SAKURA, 378, 490],
    ],
  },
  {
    name: '牛乳',
    reading: 'ぎゅうにゅう',
    unit: 'ml',
    onMemo: true,
    records: [
      [3, SAKURA, 238, 1000],
      [16, MIDORI, 218, 1000],
      [31, SAKURA, 228, 1000],
      [52, GENKI, 205, 1000],
      [75, SAKURA, 238, 1000],
    ],
  },
  {
    name: '卵',
    reading: 'たまご',
    unit: 'piece',
    onMemo: true,
    records: [
      [8, SAKURA, 268, 10],
      [24, MIDORI, 238, 10],
      [47, GENKI, 458, 20],
      [70, SAKURA, 278, 10],
    ],
  },
  {
    name: '洗濯洗剤 詰め替え',
    reading: 'せんたくせんざい つめかえ',
    unit: 'g',
    onMemo: true,
    records: [
      [12, MIDORI, 698, 1600, '特大サイズ'],
      [58, SAKURA, 398, 810],
      [96, MIDORI, 358, 810],
    ],
  },
  {
    name: '米',
    reading: 'こめ',
    unit: 'g',
    records: [
      [21, SAKURA, 3480, 5000],
      [66, GENKI, 6480, 10000],
      [110, SAKURA, 3280, 5000],
    ],
  },
  {
    name: 'トイレットペーパー',
    unit: 'm',
    records: [
      [14, MIDORI, 548, 600, '12ロール、1ロール50m'],
      [83, SAKURA, 598, 600, '12ロール、1ロール50m'],
    ],
  },
]

const toIsoDate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

/** いつ開いても最近の記録に見えるよう、日付は今日から数える */
export const createSampleTables = (today: Date): DemoTables => {
  const user_id = DEMO_SESSION.user.id
  // 「新しい順」の並びが見本の順になるよう、先頭ほど後に作ったことにする
  const createdAt = (index: number) =>
    new Date(today.getTime() - (index + 1) * 60_000).toISOString()

  const price_folders = FOLDERS.map(
    ({ name, reading }, index): PriceFolder => ({
      id: `demo-folder-${index}`,
      user_id,
      name,
      reading: reading ?? null,
      sort_order: index,
      created_at: createdAt(index),
      updated_at: createdAt(index),
    }),
  )
  const price_records = FOLDERS.flatMap(({ unit, records }, folderIndex) =>
    records.map(
      ([daysAgo, store_name, price, amount, note], index): PriceRecord => {
        const recordedOn = new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - daysAgo,
        )
        return {
          id: `demo-record-${folderIndex}-${index}`,
          user_id,
          folder_id: price_folders[folderIndex].id,
          recorded_at: toIsoDate(recordedOn),
          store_name,
          price,
          amount,
          unit,
          note: note ?? null,
          receipt_item_id: null,
          label_image_path: null,
          sort_order: index,
          created_at: recordedOn.toISOString(),
          updated_at: recordedOn.toISOString(),
        }
      },
    ),
  )
  const price_stores = [SAKURA, GENKI, MIDORI].map(
    (name, index): PriceStore => ({
      id: `demo-store-${index}`,
      user_id,
      name,
      created_at: createdAt(index),
    }),
  )
  const price_memo_items = price_folders
    .filter((_, index) => FOLDERS[index].onMemo)
    .map(
      (folder, index): MemoItemRow => ({
        id: `demo-memo-${index}`,
        user_id,
        folder_id: folder.id,
        sort_order: index,
        created_at: folder.created_at,
      }),
    )

  return { price_folders, price_records, price_stores, price_memo_items }
}
