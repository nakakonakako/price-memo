// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))

import { Auth } from './Auth'

describe('Auth', () => {
  afterEach(() => cleanup())

  it('explains the app and links to the privacy policy before login', () => {
    render(<Auth />)

    expect(
      screen.getByText('値段と内容量を記録して、店頭で前の値段と比べられます。'),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'プライバシーポリシー' })
        .getAttribute('href'),
    ).toBe('/privacy')
  })
})
