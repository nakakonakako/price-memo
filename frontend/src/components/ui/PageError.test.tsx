// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PageError } from './PageError'

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))

function placeAt(top: number, rendered = true) {
  const rect = new DOMRect(0, top, 300, 40)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect)
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(
    (rendered ? [rect] : []) as unknown as DOMRectList,
  )
}

beforeEach(() => toastError.mockReset())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('画面の上に隠れているエラーは通知でも知らせる', () => {
  placeAt(-2000)
  render(<PageError>保存に失敗しました。</PageError>)
  expect(screen.getByRole('alert').textContent).toBe('保存に失敗しました。')
  expect(toastError).toHaveBeenCalledWith('保存に失敗しました。', {
    id: 'page-error',
  })
})

it('見えているエラーと、別のタブのエラーは通知しない', () => {
  placeAt(80)
  render(<PageError>見えている</PageError>)
  cleanup()
  placeAt(0, false)
  render(<PageError>別のタブ</PageError>)
  expect(toastError).not.toHaveBeenCalled()
})
