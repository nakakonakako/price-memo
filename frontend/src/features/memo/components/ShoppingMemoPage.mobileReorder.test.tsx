// @vitest-environment jsdom
import '@/test/pointerEventPolyfill'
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
import { applyAuthIdentity, resetAuthIdentityForTests } from '@/lib/authIdentity'
import { AuthProvider } from '@/contexts/AuthContext'
import { MEMO_REORDER_LONG_PRESS_MS } from './memoMobileReorderGesture'

const listFolders = vi.fn()
const listMemoItems = vi.fn()
const listRecordsForFolders = vi.fn()
const reorderMemoItems = vi.fn()
const removeMemoItem = vi.fn()
const getSession = vi.fn()
const onAuthStateChange = vi.fn()

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}))

vi.mock('@/features/folders/api/foldersApi', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/features/folders/api/foldersApi')>()
  return {
    ...actual,
    createFolder: vi.fn(),
    listFolders: () => listFolders(),
  }
})

vi.mock('@/features/records/api/recordsApi', () => ({
  listRecords: vi.fn(),
  listRecordsForFolders: (ids: string[]) => listRecordsForFolders(ids),
}))

vi.mock('../api/memoApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/memoApi')>()
  return {
    ...actual,
    addMemoItem: vi.fn(),
    removeMemoItem: (...args: unknown[]) => removeMemoItem(...args),
    listMemoItems: () => listMemoItems(),
    reorderMemoItems: (...args: unknown[]) => reorderMemoItems(...args),
  }
})

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: () => getSession(),
      onAuthStateChange: (cb: (event: string, session: unknown) => void) =>
        onAuthStateChange(cb),
    },
  },
}))

import { ShoppingMemoPage } from './ShoppingMemoPage'

const folderA = {
  id: 'folder-a',
  user_id: 'user-a',
  name: 'A',
  created_at: '2026-01-01T00:00:00Z',
}
const folderB = {
  id: 'folder-b',
  user_id: 'user-a',
  name: 'B',
  created_at: '2026-01-01T00:00:00Z',
}
const folderC = {
  id: 'folder-c',
  user_id: 'user-a',
  name: 'C',
  created_at: '2026-01-01T00:00:00Z',
}

function memoItem(folderId: string, sortOrder: number) {
  const folder =
    folderId === 'folder-a'
      ? folderA
      : folderId === 'folder-b'
        ? folderB
        : folderC
  return {
    id: `memo-${folderId}`,
    user_id: 'user-a',
    folder_id: folderId,
    sort_order: sortOrder,
    created_at: '2026-01-01T00:00:00Z',
    folder,
  }
}

function renderPage() {
  return render(
    <AuthProvider>
      <ShoppingMemoPage active />
    </AuthProvider>,
  )
}

function liveRegion() {
  return document.querySelector('[aria-live="polite"]')
}

function withListItemRects(
  run: () => void | Promise<void>,
  rowHeight = 80,
): void | Promise<void> {
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    const base = original.call(this)
    if (this.tagName === 'LI') {
      const items = Array.from(document.querySelectorAll('li'))
      const index = items.indexOf(this as HTMLLIElement)
      const top = index >= 0 ? index * (rowHeight + 8) : 0
      return {
        ...base,
        top,
        left: base.left || 0,
        right: base.right || 320,
        bottom: top + rowHeight,
        height: rowHeight,
        width: base.width || 320,
      }
    }
    return base
  }
  const result = run()
  const restore = () => {
    HTMLElement.prototype.getBoundingClientRect = original
  }
  if (result instanceof Promise) {
    return result.finally(restore)
  }
  restore()
}

async function withListItemRectsAsync(
  run: () => void | Promise<void>,
  rowHeight = 80,
) {
  await withListItemRects(run, rowHeight)
}

function folderCardLi(folderName: string) {
  const title = within(document.body).getByText(folderName, {
    selector: '[data-memo-compact-title]',
  })
  const li = title.closest('li')
  if (!li) throw new Error(`folder card not found: ${folderName}`)
  return li as HTMLElement
}

function cardGestureSurface(folderName: string) {
  const li = folderCardLi(folderName)
  const surface = li.querySelector('[data-memo-gesture-surface]')
  if (!surface) throw new Error(`gesture surface not found: ${folderName}`)
  return surface as HTMLElement
}

function swipeRowInner(folderName: string) {
  const li = folderCardLi(folderName)
  const swipeRow = li.querySelector('[style*="translateX"]')?.parentElement
  return swipeRow?.querySelector('[style*="translateX"]') as HTMLElement
}

function reorderA11yButton(folderName: string) {
  return screen.getByLabelText(`${folderName}の並べ替え`)
}

async function withLongPressTimers(run: () => void | Promise<void>) {
  vi.useFakeTimers()
  try {
    await run()
  } finally {
    vi.useRealTimers()
  }
}

function touchAt(
  surfaceEl: HTMLElement,
  type: 'start' | 'move' | 'end' | 'cancel',
  clientY: number,
  clientX = 120,
  opts?: { cancelable?: boolean },
) {
  const touch = { identifier: 1, clientX, clientY, target: surfaceEl }
  if (type === 'start') {
    fireEvent.touchStart(surfaceEl, { touches: [touch], targetTouches: [touch] })
    return
  }
  const docTarget = document
  if (type === 'move') {
    fireEvent.touchMove(docTarget, {
      touches: [touch],
      targetTouches: [touch],
      cancelable: opts?.cancelable ?? true,
    })
  } else if (type === 'cancel') {
    fireEvent.touchCancel(docTarget, { touches: [], changedTouches: [touch] })
  } else {
    fireEvent.touchEnd(docTarget, { changedTouches: [touch], touches: [] })
  }
}

async function longPressDrag(
  el: HTMLElement,
  endY: number,
  opts?: { cancel?: boolean },
) {
  await withLongPressTimers(async () => {
    await act(async () => {
      touchAt(el, 'start', 240)
      vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
      touchAt(el, 'move', endY)
      if (opts?.cancel) {
        touchAt(el, 'cancel', endY)
      } else {
        touchAt(el, 'end', endY)
      }
    })
  })
}

function pointerSwipe(
  el: HTMLElement,
  opts: { dy: number; dx?: number; cancel?: boolean; endY?: number },
) {
  const startX = 120
  const startY = 240
  const dx = opts.dx ?? 0
  const endY = opts.endY ?? startY + (opts.dy ?? 0)
  const pointerInit = {
    clientX: startX,
    clientY: startY,
    button: 0,
    buttons: 1,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  }
  el.setPointerCapture = vi.fn()
  el.releasePointerCapture = vi.fn()
  fireEvent.pointerDown(el, pointerInit)
  if (endY !== startY || dx !== 0) {
    fireEvent.pointerMove(el, {
      ...pointerInit,
      clientX: startX + dx,
      clientY: endY,
    })
  }
  if (opts.cancel) {
    fireEvent.pointerCancel(el, {
      ...pointerInit,
      clientX: startX + dx,
      clientY: endY,
    })
    return
  }
  fireEvent.pointerUp(el, {
    ...pointerInit,
    clientX: startX + dx,
    clientY: endY,
    buttons: 0,
  })
}

describe('ShoppingMemoPage mobile reorder', () => {
  beforeEach(() => {
    resetAuthIdentityForTests()
    listFolders.mockReset()
    listMemoItems.mockReset()
    listRecordsForFolders.mockReset()
    reorderMemoItems.mockReset()
    removeMemoItem.mockReset()
    getSession.mockReset()
    onAuthStateChange.mockReset()

    onAuthStateChange.mockImplementation(() => {
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    })
    getSession.mockResolvedValue({
      data: {
        session: {
          user: { id: 'user-a' },
          access_token: 'token-a',
          refresh_token: 'refresh',
        },
      },
    })

    listFolders.mockResolvedValue([folderA, folderB])
    listRecordsForFolders.mockResolvedValue([])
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
    vi.useRealTimers()
    cleanup()
    resetAuthIdentityForTests()
  })

  it('moves item with arrow key on the screen-reader reorder control', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(reorderA11yButton('B')).toBeTruthy()
    })

    const control = reorderA11yButton('B')
    expect(control.classList.contains('memo-reorder-a11y-btn')).toBe(true)
    control.focus()
    await act(async () => {
      fireEvent.keyDown(control, { key: 'ArrowUp' })
    })

    await waitFor(() => {
      expect(reorderMemoItems).toHaveBeenCalledWith(
        ['folder-a', 'folder-b'],
        ['folder-b', 'folder-a'],
      )
    })

    await waitFor(() => {
      expect(liveRegion()?.textContent).toBe('Bを1番目に移動しました')
    })
  })

  it('commits drag reorder when long-pressing and dragging the first item to the end', async () => {
    listMemoItems.mockResolvedValue([
      memoItem('folder-a', 0),
      memoItem('folder-b', 1),
      memoItem('folder-c', 2),
    ])
    listFolders.mockResolvedValue([folderA, folderB, folderC])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('A')).toBeTruthy()
    })

    await withListItemRectsAsync(async () => {
      const surface = cardGestureSurface('A')
      // 2行ぶん（88px × 2）下へ動かす
      await longPressDrag(surface, 240 + 176)

      await waitFor(() => {
        expect(reorderMemoItems).toHaveBeenCalledWith(
          ['folder-a', 'folder-b', 'folder-c'],
          ['folder-b', 'folder-c', 'folder-a'],
        )
      })
    })
  })

  it('commits drag reorder after long press and a small vertical move', async () => {
    listMemoItems.mockResolvedValue([
      memoItem('folder-a', 0),
      memoItem('folder-b', 1),
      memoItem('folder-c', 2),
    ])
    listFolders.mockResolvedValue([folderA, folderB, folderC])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    await withListItemRectsAsync(async () => {
      const surface = cardGestureSurface('B')
      await longPressDrag(surface, 30)

      await waitFor(() => {
        expect(reorderMemoItems).toHaveBeenCalledWith(
          ['folder-a', 'folder-b', 'folder-c'],
          ['folder-b', 'folder-a', 'folder-c'],
        )
      })
    })
  })

  it('does not commit reorder when touch is cancelled mid-drag', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const surface = cardGestureSurface('B')
    await longPressDrag(surface, 180, { cancel: true })

    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('moves the other rows out of the way while dragging upward', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    await withListItemRectsAsync(async () => {
      const surface = cardGestureSurface('B')
      await withLongPressTimers(async () => {
        await act(async () => {
          touchAt(surface, 'start', 200)
          vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
          touchAt(surface, 'move', 30)
        })
      })

      await waitFor(() => {
        // 1行（80px）と間隔（8px）のぶん、A が下がり B の空き枠が上がる
        const shiftOf = (name: string) =>
          folderCardLi(name)
            .querySelector('[data-reorder-shift]')
            ?.getAttribute('data-reorder-shift')
        expect(shiftOf('A')).toBe('88')
        expect(shiftOf('B')).toBe('-88')
      })
    })
  })

  it('does not announce success when reorder RPC fails', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockRejectedValue(new Error('network'))

    renderPage()

    await waitFor(() => {
      expect(reorderA11yButton('B')).toBeTruthy()
    })

    const control = reorderA11yButton('B')
    control.focus()
    await act(async () => {
      fireEvent.keyDown(control, { key: 'ArrowUp' })
    })

    await waitFor(() => {
      expect(reorderMemoItems).toHaveBeenCalled()
    })

    expect(liveRegion()?.textContent ?? '').not.toMatch(/移動しました/)
  })

  it('cancels long press when finger moves before hold completes', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const surface = cardGestureSurface('B')
    await withLongPressTimers(async () => {
      await act(async () => {
        touchAt(surface, 'start', 200)
        touchAt(surface, 'move', 170)
        vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
        touchAt(surface, 'end', 170)
      })
    })

    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('keeps the lifted row its own height so the list does not move', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    const rowHeight = 52

    await withListItemRectsAsync(async () => {
      renderPage()

      await waitFor(() => {
        expect(screen.getByText('B')).toBeTruthy()
      })

      const surface = cardGestureSurface('B')
      await withLongPressTimers(async () => {
        await act(async () => {
          touchAt(surface, 'start', 240)
          vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
          touchAt(surface, 'move', 200)
        })
      })

      await waitFor(() => {
        const placeholder = document.querySelector(
          'li [aria-hidden="true"].border-dashed',
        ) as HTMLElement | null
        expect(placeholder?.style.height).toBe(`${rowHeight}px`)
        // ほかの行の単価も隠さない
        expect(folderCardLi('A').textContent).toContain('記録なし')
      })
    }, rowHeight)
  })

  it('does not start reorder when swiping horizontally for delete', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const swipeRow = screen.getByText('B').closest('[style*="translateX"]')
      ?.parentElement as HTMLElement
    const inner = swipeRow?.querySelector('[style*="translateX"]') as HTMLElement

    await withLongPressTimers(async () => {
      await act(async () => {
        touchAt(cardGestureSurface('B'), 'start', 200)
        pointerSwipe(inner, { dx: -120, dy: 0, endY: 200 })
        vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
      })
    })

    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('does not delete when horizontal pointer moves after long-press drag starts', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)
    removeMemoItem.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const surface = cardGestureSurface('B')

    await withListItemRectsAsync(async () => {
      await withLongPressTimers(async () => {
        await act(async () => {
          touchAt(surface, 'start', 240)
          vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
          touchAt(surface, 'move', 200)
        })
      })

      const inner = swipeRowInner('B')
      await act(async () => {
        pointerSwipe(inner, { dx: -140, dy: 0, endY: 240 })
      })

      await withLongPressTimers(async () => {
        await act(async () => {
          touchAt(surface, 'end', 200)
        })
      })
    })

    expect(removeMemoItem).not.toHaveBeenCalled()
  })

  it('swipes left to delete once before long press completes', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)
    removeMemoItem.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const inner = swipeRowInner('B')
    await act(async () => {
      pointerSwipe(inner, { dx: -140, dy: 0, endY: 240 })
    })

    await waitFor(() => {
      expect(removeMemoItem).toHaveBeenCalledTimes(1)
      expect(removeMemoItem).toHaveBeenCalledWith('folder-b')
    })
    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('opens the card after a short touchstart/end and click on the title region', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const titleToggle = screen.getByText('B').closest('[data-memo-card-toggle]')
    expect(titleToggle).toBeTruthy()

    await withLongPressTimers(async () => {
      await act(async () => {
        touchAt(titleToggle as HTMLElement, 'start', 240)
        vi.advanceTimersByTime(100)
        touchAt(titleToggle as HTMLElement, 'end', 240)
        fireEvent.click(titleToggle as HTMLElement)
      })
    })

    await waitFor(() => {
      expect(screen.getByPlaceholderText('店で絞り込む')).toBeTruthy()
    })
    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('starts reorder when long-pressing the card title toggle region', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const titleToggle = screen.getByText('B').closest('[data-memo-card-toggle]')
    expect(titleToggle).toBeTruthy()

    await withListItemRectsAsync(async () => {
      await longPressDrag(titleToggle as HTMLElement, 30)
    })

    await waitFor(() => {
      expect(reorderMemoItems).toHaveBeenCalledWith(
        ['folder-a', 'folder-b'],
        ['folder-b', 'folder-a'],
      )
    })
  })

  it('keeps open state and form input after a successful reorder', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    await act(async () => {
      fireEvent.click(screen.getByText('B'))
    })

    await waitFor(() => {
      expect(screen.getByPlaceholderText('店で絞り込む')).toBeTruthy()
    })

    const compareInput = screen.getByPlaceholderText(
      '店で絞り込む',
    ) as HTMLInputElement
    await act(async () => {
      fireEvent.change(compareInput, { target: { value: 'テスト店' } })
    })

    await withListItemRectsAsync(async () => {
      await longPressDrag(cardGestureSurface('B'), 30)
    })

    await waitFor(() => {
      expect(reorderMemoItems).toHaveBeenCalledWith(
        ['folder-a', 'folder-b'],
        ['folder-b', 'folder-a'],
      )
    })

    await waitFor(() => {
      expect(screen.getByPlaceholderText('店で絞り込む')).toBeTruthy()
      expect(
        (screen.getByPlaceholderText('店で絞り込む') as HTMLInputElement)
          .value,
      ).toBe('テスト店')
    })
  })

  it('does not call reorder RPC on non-cancelable touchmove during drag', async () => {
    listMemoItems.mockResolvedValue([memoItem('folder-a', 0), memoItem('folder-b', 1)])
    reorderMemoItems.mockResolvedValue(undefined)

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('B')).toBeTruthy()
    })

    const surface = cardGestureSurface('B')

    await withLongPressTimers(async () => {
      await act(async () => {
        touchAt(surface, 'start', 240)
        vi.advanceTimersByTime(MEMO_REORDER_LONG_PRESS_MS)
        touchAt(surface, 'move', 200, 120, { cancelable: false })
        touchAt(surface, 'end', 200)
      })
    })

    expect(reorderMemoItems).not.toHaveBeenCalled()
  })

  it('suppresses text selection on the add-memo control', async () => {
    listMemoItems.mockResolvedValue([])

    renderPage()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'メモを追加' })).toBeTruthy()
    })

    const addButton = screen.getByRole('button', { name: 'メモを追加' })
    expect(addButton.className).toContain('select-none')
    expect(addButton.className).toContain('[-webkit-touch-callout:none]')
  })

  it('opens the add form at the top even when pressed far down the list', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    renderPage()
    const addButton = await screen.findByRole('button', { name: 'メモを追加' })

    fireEvent.click(addButton)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(document.activeElement).toBe(screen.getByLabelText('品目名'))

    // もう一度押すと閉じるだけで、画面は動かさない
    fireEvent.click(addButton)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('品目名')).toBeNull()
    scrollTo.mockRestore()
  })
})
