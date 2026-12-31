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
import { useState } from 'react'
import type { PriceRecord } from '@/features/records/types'
import {
  FolderMemoCard,
  type RecordStoreCandidate,
} from './FolderMemoCard'

const useMediaQuery = vi.fn(() => false)

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => useMediaQuery(query),
}))

vi.mock('@/components/catalog/DraggableCatalogItem', () => ({
  DraggableCatalogItem: ({
    children,
    onClick,
  }: {
    children: React.ReactNode
    onClick?: () => void
  }) => (
    <div data-testid="draggable" onClick={onClick}>
      {children}
    </div>
  ),
}))

const compareStoreField = vi.fn()
const recordStoreField = vi.fn()

vi.mock('@/components/StoreField', () => ({
  StoreField: (props: {
    value: string
    onChange: (v: string) => void
    allowRegister?: boolean
    placeholder?: string
    candidateNames?: readonly string[]
    clearable?: boolean
    clearAriaLabel?: string
  }) => {
    const label =
      props.allowRegister === false ? 'compare-store' : 'record-store'
    const track =
      props.allowRegister === false ? compareStoreField : recordStoreField
    track(props)
    return (
      <>
        <input
          aria-label={label}
          placeholder={props.placeholder}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.clearable && props.value ? (
          <button
            type="button"
            aria-label={props.clearAriaLabel ?? 'クリア'}
            onClick={() => props.onChange('')}
          >
            比較クリア
          </button>
        ) : null}
      </>
    )
  },
}))

vi.mock('@/features/records/api/recordsApi', () => ({
  createRecord: vi.fn(),
}))

vi.mock('./MemoMobileReorder', () => ({
  MemoMobileReorderA11yControls: () => null,
  MemoMobileReorderGestureRoot: ({
    children,
  }: {
    children: React.ReactNode
  }) => <>{children}</>,
  MemoMobileReorderInsertMarker: () => null,
  MemoMobileReorderItemRegistrar: () => null,
}))

const sampleRecords: PriceRecord[] = [
  {
    id: 'r1',
    folder_id: 'f1',
    recorded_at: '2026-01-10',
    store_name: '店A',
    price: 100,
    amount: 100,
    unit: 'g',
    note: null,
    created_at: '2026-01-10T00:00:00Z',
    updated_at: '2026-01-10T00:00:00Z',
    user_id: 'u1',
  },
  {
    id: 'r2',
    folder_id: 'f1',
    recorded_at: '2026-01-15',
    store_name: '店A',
    price: 150,
    amount: 100,
    unit: 'g',
    note: null,
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    user_id: 'u1',
  },
]

const recordsTwoStores: PriceRecord[] = [
  ...sampleRecords,
  {
    ...sampleRecords[0],
    id: 'r3',
    store_name: '店B',
    recorded_at: '2026-01-20',
  },
]

/** 1列の表示では、値段と内容量を入れてから記録の入力を開く */
function openRecordFields() {
  fireEvent.click(screen.getByRole('button', { name: 'この値段を記録' }))
}

describe('FolderMemoCard BL-10 record flow', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    useMediaQuery.mockImplementation(() => false)
    vi.stubGlobal('scrollTo', vi.fn())
  })

  describe.each([
    { viewport: 'desktop', isMobile: false },
    { viewport: 'mobile', isMobile: true },
  ])('stats metadata row ($viewport)', ({ isMobile }) => {
    const shownDate = '2026-01-15'

    beforeEach(() => {
      useMediaQuery.mockImplementation((query: string) =>
        query === '(max-width: 1023px)' ? isMobile : false,
      )
    })

    it('shows compare store and latest date when collapsed', () => {
      render(
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={sampleRecords}
          onSaved={vi.fn()}
        />,
      )

      // スマホは一覧を短く保つため、直近の日付を出さない
      expect(screen.queryByText(shownDate) !== null).toBe(!isMobile)
      expect(screen.queryByText(/^(\d+\/)?1\/15$/)).toBeNull()
      expect(screen.getByText('直近')).toBeTruthy()
    })

    it('shows the filtered store next to the name once collapsed', () => {
      if (!isMobile) return

      render(
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={recordsTwoStores}
          onSaved={vi.fn()}
        />,
      )

      fireEvent.click(screen.getByText('牛乳'))
      fireEvent.change(screen.getByLabelText('compare-store'), {
        target: { value: '店A' },
      })
      fireEvent.click(screen.getByText('牛乳'))

      expect(screen.getByText('牛乳').nextElementSibling?.textContent).toBe(
        '店A',
      )
    })

    it('hides compare store and latest date when expanded without trial price', () => {
      render(
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={recordsTwoStores}
          onSaved={vi.fn()}
        />,
      )

      fireEvent.click(screen.getByText('牛乳'))
      fireEvent.change(screen.getByLabelText('compare-store'), {
        target: { value: '店A' },
      })

      expect(screen.queryByText(shownDate)).toBeNull()
      expect(screen.queryByText('店A', { selector: 'p' })).toBeNull()
    })

    it('hides compare store and latest date when expanded with trial price', () => {
      render(
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={recordsTwoStores}
          onSaved={vi.fn()}
        />,
      )

      fireEvent.click(screen.getByText('牛乳'))
      fireEvent.change(screen.getByLabelText('compare-store'), {
        target: { value: '店A' },
      })
      fireEvent.change(screen.getByLabelText('値段'), {
        target: { value: '200' },
      })
      fireEvent.change(screen.getByLabelText('内容量'), {
        target: { value: '100' },
      })

      expect(screen.getByText('平均比')).toBeTruthy()
      expect(screen.queryByText(shownDate)).toBeNull()
      expect(screen.queryByText('店A', { selector: 'p' })).toBeNull()
    })
  })

  it('scopes stats to compare store independently from record store on save', async () => {
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockResolvedValue({
      ...sampleRecords[0],
      id: 'r-new',
      store_name: '記録店',
      price: 398,
      amount: 250,
    })

    const onSaved = vi.fn()
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="テスト品目"
        records={recordsTwoStores}
        onSaved={onSaved}
      />,
    )

    fireEvent.click(screen.getByText('テスト品目'))

    fireEvent.change(screen.getByLabelText('compare-store'), {
      target: { value: '店A' },
    })
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '398' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '250' },
    })


    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '記録店' },
    })

    fireEvent.click(screen.getByRole('button', { name: '記録する' }))

    await waitFor(() => {
      expect(createRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          store_name: '記録店',
          price: 398,
          amount: 250,
          unit: 'g',
        }),
      )
    })

    expect(compareStoreField).toHaveBeenCalled()
    expect(recordStoreField).toHaveBeenCalled()
    expect((screen.getByLabelText('値段') as HTMLInputElement).value).toBe(
      '398',
    )
  })

  it('keeps trial inputs when save fails', async () => {
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockRejectedValue(new Error('network'))

    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '500' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '200' },
    })
    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '記録店' },
    })
    fireEvent.click(screen.getByRole('button', { name: '記録する' }))

    await waitFor(() => {
      expect(createRecord).toHaveBeenCalled()
    })

    expect((screen.getByLabelText('値段') as HTMLInputElement).value).toBe(
      '500',
    )
    expect((screen.getByLabelText('内容量') as HTMLInputElement).value).toBe(
      '200',
    )
  })

  it('does not treat empty price as zero-yen trial (cannot record without price)', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '200' },
    })

    expect(screen.queryByRole('button', { name: 'この値段を記録' })).toBeNull()
    expect(screen.queryByRole('button', { name: '記録する' })).toBeNull()
  })

  it('does not record when Enter is pressed in the trial price', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByText('牛乳'))
    // fireEvent は、既定の動作が止められると false を返す
    for (const label of ['値段', '内容量']) {
      expect(
        fireEvent.keyDown(screen.getByLabelText(label), { key: 'Enter' }),
      ).toBe(false)
    }
  })

  it('allows zero-yen trial when price is explicitly 0', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '0' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '200' },
    })

    openRecordFields()
    expect(
      (screen.getByRole('button', { name: '記録する' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false)
  })

  it('shows historical unit prices when trial price is empty', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    expect(screen.getByText('平均')).toBeTruthy()
    expect(screen.getByText('最安')).toBeTruthy()
    expect(screen.getByText('直近')).toBeTruthy()
    expect(screen.queryByText('平均比')).toBeNull()
    expect(screen.getAllByText('¥100').length).toBeGreaterThan(0)
  })

  it('promotes yen diffs with comparison labels when trial is comparable', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })

    expect(screen.getByText('平均比')).toBeTruthy()
    expect(screen.getByText('最安比')).toBeTruthy()
    expect(screen.getByText('直近比')).toBeTruthy()
    expect(screen.getByText(/円\/100g/)).toBeTruthy()
    expect(screen.getByText('+75円↑')).toBeTruthy()
    expect(screen.getByText('+100円↑')).toBeTruthy()
    expect(screen.getByText('+50円↑')).toBeTruthy()
  })

  it('does not show comparison labels without a trial price', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })

    expect(screen.getByText('平均')).toBeTruthy()
    expect(screen.queryByText('平均比')).toBeNull()
    // 単価は値段が入るまで出さない
    expect(screen.queryByText('単価')).toBeNull()
  })

  it('shares record store candidate across cards on the same confirmation date', async () => {
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockImplementation(async (input) => ({
      ...sampleRecords[0],
      id: 'r-new',
      folder_id: input.folder_id,
      store_name: input.store_name,
      recorded_at: input.recorded_at,
      price: input.price,
      amount: input.amount,
      unit: input.unit,
      note: input.note ?? null,
    }))

    function TwoCardsHarness() {
      const [candidate, setCandidate] = useState<RecordStoreCandidate | null>(
        null,
      )
      const onSaved = (record: PriceRecord) => {
        setCandidate({
          recordedAt: record.recorded_at,
          storeName: record.store_name,
        })
      }
      return (
        <>
          <FolderMemoCard
            folderId="f1"
            folderName="品目A"
            records={sampleRecords}
            recordStoreCandidate={candidate}
            onSaved={onSaved}
          />
          <FolderMemoCard
            folderId="f2"
            folderName="品目B"
            records={[]}
            recordStoreCandidate={candidate}
            onSaved={vi.fn()}
          />
        </>
      )
    }

    render(<TwoCardsHarness />)

    fireEvent.click(screen.getByText('品目A'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })
    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '記録店' },
    })
    fireEvent.click(screen.getByRole('button', { name: '記録する' }))

    await waitFor(() => {
      expect(createRecord).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByText('品目A'))
    fireEvent.click(screen.getByText('品目B'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })
    openRecordFields()

    await waitFor(() => {
      expect((screen.getByLabelText('record-store') as HTMLInputElement).value).toBe(
        '記録店',
      )
    })
  })
})

describe('FolderMemoCard BL-11 compare store candidates', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    useMediaQuery.mockImplementation(() => false)
    vi.stubGlobal('scrollTo', vi.fn())
  })

  it('passes record-derived store names to compare StoreField only', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={recordsTwoStores}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })

    openRecordFields()
    expect(screen.getByLabelText('record-store')).toBeTruthy()
    expect(recordStoreField).toHaveBeenCalled()

    const compareProps = compareStoreField.mock.calls.at(-1)?.[0]
    expect(compareProps?.candidateNames).toEqual(['店A', '店B'])
    expect(compareProps?.allowRegister).toBe(false)
    expect(compareProps?.clearable).toBe(true)
    expect(compareProps?.clearAriaLabel).toBe('店の絞り込みを解除')
    expect(compareProps?.placeholder).toBe('店で絞り込む')

    const recordProps = recordStoreField.mock.calls.at(-1)?.[0]
    expect(recordProps?.candidateNames).toBeUndefined()
    expect(recordProps?.allowRegister).not.toBe(false)
    expect(recordProps?.clearable).toBeUndefined()
  })

  it.each([
    ['記録がない', [] as PriceRecord[]],
    ['店が1つだけ', sampleRecords],
  ])('%s品目には、店の絞り込みを出さない', (_, records) => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={records}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))

    expect(screen.getByLabelText('値段')).toBeTruthy()
    expect(screen.queryByLabelText('compare-store')).toBeNull()
  })

  it('updates compare candidates after save adds a new store on the folder', async () => {
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockResolvedValue({
      ...sampleRecords[0],
      id: 'r-new',
      store_name: '新店',
    })

    function Harness() {
      const [records, setRecords] = useState<PriceRecord[]>(sampleRecords)
      return (
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={records}
          onSaved={(r) => setRecords((prev) => [...prev, r])}
        />
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByText('牛乳'))

    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })
    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '新店' },
    })
    fireEvent.click(screen.getByRole('button', { name: '記録する' }))

    await waitFor(() => {
      expect(compareStoreField.mock.calls.at(-1)?.[0].candidateNames).toEqual([
        '店A',
        '新店',
      ])
    })
  })

  it('clears compare store when its records are removed', () => {
    function Harness() {
      const [records, setRecords] = useState(recordsTwoStores)
      return (
        <>
          <FolderMemoCard
            folderId="f1"
            folderName="牛乳"
            records={records}
            onSaved={vi.fn()}
          />
          <button
            type="button"
            onClick={() =>
              setRecords([
                ...sampleRecords,
                { ...sampleRecords[0], id: 'r4', store_name: '店C' },
              ])
            }
          >
            drop店B
          </button>
        </>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('compare-store'), {
      target: { value: '店B' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'drop店B' }))

    expect((screen.getByLabelText('compare-store') as HTMLInputElement).value).toBe(
      '',
    )
  })

  it('includes legacy store names missing from master in compare candidates', () => {
    const legacyRecords: PriceRecord[] = [
      ...sampleRecords,
      {
        ...sampleRecords[0],
        id: 'r-legacy',
        store_name: 'マスタ未登録店',
      },
    ]

    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={legacyRecords}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))

    expect(compareStoreField.mock.calls.at(-1)?.[0].candidateNames).toEqual([
      '店A',
      'マスタ未登録店',
    ])
  })

  it('does not put other folders stores into compare candidates', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="品目A"
        records={recordsTwoStores}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('品目A'))

    expect(compareStoreField.mock.calls.at(-1)?.[0].candidateNames).toEqual([
      '店A',
      '店B',
    ])
    expect(
      compareStoreField.mock.calls.at(-1)?.[0].candidateNames,
    ).not.toContain('別の品目の店')
  })

  it('clears compare store to all-store scope while keeping trial and record section', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={recordsTwoStores}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('compare-store'), {
      target: { value: '店A' },
    })
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '250' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '500' },
    })
    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '記録店' },
    })

    fireEvent.click(screen.getByRole('button', { name: '店の絞り込みを解除' }))

    expect(
      (screen.getByLabelText('compare-store') as HTMLInputElement).value,
    ).toBe('')
    expect((screen.getByLabelText('値段') as HTMLInputElement).value).toBe('250')
    expect((screen.getByLabelText('内容量') as HTMLInputElement).value).toBe(
      '500',
    )
    expect(
      (screen.getByLabelText('record-store') as HTMLInputElement).value,
    ).toBe('記録店')
    expect(screen.getByLabelText('record-store')).toBeTruthy()
  })

  it('does not render compare clear on record StoreField', () => {
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={recordsTwoStores}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })
    openRecordFields()
    fireEvent.change(screen.getByLabelText('record-store'), {
      target: { value: '記録店' },
    })

    expect(
      screen.queryByRole('button', { name: '店の絞り込みを解除' }),
    ).toBeNull()
  })
})

describe('FolderMemoCard list and detail side by side', () => {
  function Harness({
    onSelect,
    onRemove,
    records = [],
  }: {
    onSelect: () => void
    onRemove?: () => void
    records?: PriceRecord[]
  }) {
    const [container, setContainer] = useState<HTMLElement | null>(null)
    const [selected, setSelected] = useState(true)
    return (
      <>
        <FolderMemoCard
          folderId="f1"
          folderName="牛乳"
          records={records}
          onSaved={vi.fn()}
          onRemoveFromMemo={onRemove}
          detailContainer={container}
          selected={selected}
          onSelect={() => {
            onSelect()
            setSelected(true)
          }}
        />
        <section aria-label="詳細" ref={setContainer} />
        <button type="button" onClick={() => setSelected(false)}>
          別の品目
        </button>
      </>
    )
  }

  beforeEach(() => {
    useMediaQuery.mockReturnValue(false)
  })
  afterEach(cleanup)

  it('shows the form in the detail pane, outside the draggable row, and keeps the draft', () => {
    const onSelect = vi.fn()
    render(<Harness onSelect={onSelect} />)

    const price = screen.getByLabelText('値段') as HTMLInputElement
    expect(screen.getByLabelText('詳細').contains(price)).toBe(true)
    expect(screen.getByTestId('draggable').contains(price)).toBe(false)
    fireEvent.change(price, { target: { value: '250' } })

    fireEvent.click(screen.getByRole('button', { name: '別の品目' }))
    expect(screen.queryByLabelText('値段')).toBeNull()

    fireEvent.click(screen.getByTestId('draggable'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('値段') as HTMLInputElement).value).toBe('250')
  })
  it('drops the saved message once the next price is typed', async () => {
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockResolvedValue({ ...sampleRecords[0], id: 'r9' })
    render(<Harness onSelect={vi.fn()} records={sampleRecords} />)
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    type('値段', '200')
    type('内容量', '100')
    type('record-store', '店A')
    fireEvent.click(screen.getByRole('button', { name: '記録する' }))
    expect(await screen.findByText('記録しました')).toBeTruthy()

    type('値段', '300')
    expect(screen.queryByText('記録しました')).toBeNull()
  })

  it('moves to the new day by itself, but keeps a date chosen by hand', () => {
    const card = (today: string) => (
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={[]}
        onSaved={vi.fn()}
        today={today}
      />
    )
    const { rerender } = render(card('2026-12-31'))
    fireEvent.click(screen.getByText('牛乳'))
    for (const label of ['値段', '内容量']) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: '100' },
      })
    }
    openRecordFields()
    const date = () => screen.getByLabelText('日付') as HTMLInputElement
    expect(date().value).toBe('2026-12-31')
    rerender(card('2027-01-01'))
    expect(date().value).toBe('2027-01-01')

    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    rerender(card('2027-01-02'))
    expect(date().value).toBe('2026-12-20')
  })

  it('keeps the list to names and compares in the detail', () => {
    render(<Harness onSelect={vi.fn()} records={sampleRecords} />)
    expect(screen.getByTestId('draggable').textContent).toBe('牛乳')
    const past = within(screen.getByRole('region', { name: 'これまでの単価' }))
    expect(past.getByText('平均')).toBeTruthy()
    expect(past.queryByText(/高い|安い|同じ/)).toBeNull()

    fireEvent.change(screen.getByLabelText('値段'), {
      target: { value: '2000' },
    })
    fireEvent.change(screen.getByLabelText('内容量'), {
      target: { value: '100' },
    })
    expect(past.getAllByText(/円高い$/)).toHaveLength(3)
  })

  it('removes the memo from the list row without selecting it', () => {
    const onSelect = vi.fn()
    const onRemove = vi.fn()
    render(<Harness onSelect={onSelect} onRemove={onRemove} />)
    const button = screen.getByRole('button', { name: '牛乳をメモから外す' })
    expect(screen.getByLabelText('詳細').contains(button)).toBe(false)
    fireEvent.click(button)
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('FolderMemoCard mobile item actions', () => {
  afterEach(cleanup)

  it('shows them on the name row only while open, without toggling the card', () => {
    useMediaQuery.mockImplementation(
      (query: string) => query === '(max-width: 1023px)',
    )
    const onOpenFolder = vi.fn()
    const onRemoveFromMemo = vi.fn()
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={[]}
        onSaved={vi.fn()}
        onOpenFolder={onOpenFolder}
        onRemoveFromMemo={onRemoveFromMemo}
      />,
    )
    expect(screen.queryByRole('button', { name: 'メモから外す' })).toBeNull()

    fireEvent.click(screen.getByText('牛乳'))
    fireEvent.click(screen.getByRole('button', { name: 'フォルダで見る' }))
    fireEvent.click(screen.getByRole('button', { name: 'メモから外す' }))

    expect(onOpenFolder).toHaveBeenCalledTimes(1)
    expect(onRemoveFromMemo).toHaveBeenCalledTimes(1)
    // 押しても閉じない
    expect(screen.getByLabelText('値段')).toBeTruthy()
  })
})

describe('FolderMemoCard record fields in one column', () => {
  afterEach(cleanup)

  it('stay closed until asked for, and close again once saved', async () => {
    useMediaQuery.mockImplementation(
      (query: string) => query === '(max-width: 1023px)',
    )
    const { createRecord } = await import('@/features/records/api/recordsApi')
    vi.mocked(createRecord).mockResolvedValue({ ...sampleRecords[0], id: 'r9' })
    render(
      <FolderMemoCard
        folderId="f1"
        folderName="牛乳"
        records={sampleRecords}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByText('牛乳'))
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    type('値段', '200')
    type('内容量', '100')
    expect(screen.getByText('単価')).toBeTruthy()
    expect(screen.queryByLabelText('record-store')).toBeNull()

    openRecordFields()
    type('record-store', '店A')
    // 値段を打ち直す間も、入れた店は消えない
    type('値段', '')
    expect(
      (screen.getByLabelText('record-store') as HTMLInputElement).value,
    ).toBe('店A')
    type('値段', '210')
    fireEvent.click(screen.getByRole('button', { name: '記録する' }))

    expect(await screen.findByText('記録しました')).toBeTruthy()
    expect(screen.queryByLabelText('record-store')).toBeNull()
  })
})
