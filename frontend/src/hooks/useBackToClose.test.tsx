// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installBackLayers } from '@/lib/backLayers'
import { useBackToClose } from './useBackToClose'

const { useMediaQuery } = vi.hoisted(() => ({ useMediaQuery: vi.fn() }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery }))

function Layer(props: { open: boolean; onClose: () => void; behind?: boolean }) {
  useBackToClose(props.open, props.onClose, { behind: props.behind })
  return null
}

const depth = () => (history.state?.backLayers as number | undefined) ?? 0
/** 履歴の移動と、そのあとの調整が終わるまで待つ */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
  })
const goBack = async () => {
  history.back()
  await settle()
}

describe('useBackToClose', () => {
  let uninstall: () => void
  const closeDetail = vi.fn()
  const closeDialog = vi.fn()
  const view = (detail: boolean, dialog: boolean) => (
    <>
      <Layer open={dialog} onClose={closeDialog} />
      <Layer open={detail} onClose={closeDetail} behind />
    </>
  )

  beforeEach(() => {
    vi.resetAllMocks()
    useMediaQuery.mockReturnValue(false)
    uninstall = installBackLayers()
  })

  afterEach(async () => {
    cleanup()
    await settle()
    expect(depth()).toBe(0)
    uninstall()
  })

  it('closes the dialog first, then the detail behind it', async () => {
    const { rerender } = render(view(true, true))
    await settle()
    expect(depth()).toBe(2)

    closeDialog.mockImplementation(() => rerender(view(true, false)))
    closeDetail.mockImplementation(() => rerender(view(false, false)))
    await goBack()
    expect(closeDialog).toHaveBeenCalledTimes(1)
    expect(closeDetail).not.toHaveBeenCalled()
    expect(depth()).toBe(1)

    await goBack()
    expect(closeDetail).toHaveBeenCalledTimes(1)
    expect(depth()).toBe(0)
  })

  it('drops the extra entry when closed on screen, without closing others', async () => {
    const { rerender } = render(view(true, true))
    await settle()
    rerender(view(true, false))
    await settle()
    expect(depth()).toBe(1)
    expect(closeDetail).not.toHaveBeenCalled()
    expect(closeDialog).not.toHaveBeenCalled()
  })

  it('keeps an entry for a screen that refuses to close', async () => {
    render(view(false, true))
    await settle()
    await goBack()
    expect(closeDialog).toHaveBeenCalledTimes(1)
    expect(depth()).toBe(1)
  })

  it('ignores going forward to a closed screen', async () => {
    const { rerender } = render(view(true, false))
    await settle()
    closeDetail.mockImplementation(() => rerender(view(false, false)))
    await goBack()
    history.forward()
    await settle()
    expect(depth()).toBe(0)
    expect(closeDetail).toHaveBeenCalledTimes(1)
  })

  it('does not touch the history on a large screen', async () => {
    useMediaQuery.mockReturnValue(true)
    render(view(true, true))
    await settle()
    expect(depth()).toBe(0)
  })
})
