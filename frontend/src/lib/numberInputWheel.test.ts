// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { installNumberInputWheelGuard } from './numberInputWheel'

describe('installNumberInputWheelGuard', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('leaves a number field on wheel so the page scrolls instead of the value', () => {
    const uninstall = installNumberInputWheelGuard()
    document.body.innerHTML = '<input type="number" /><input type="text" />'
    const [number, text] = document.querySelectorAll('input')

    number.focus()
    number.dispatchEvent(new Event('wheel', { bubbles: true }))
    expect(document.activeElement).not.toBe(number)

    text.focus()
    text.dispatchEvent(new Event('wheel', { bubbles: true }))
    expect(document.activeElement).toBe(text)

    uninstall()
    number.focus()
    number.dispatchEvent(new Event('wheel', { bubbles: true }))
    expect(document.activeElement).toBe(number)
  })
})
