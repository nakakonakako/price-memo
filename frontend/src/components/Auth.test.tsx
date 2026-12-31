// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DATA_HANDLING_DISCLOSURE_TEST_ID } from '@/features/data-management/components/DataHandlingDisclosureContent'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}))

vi.mock('@/components/DialogShell', () => ({
  DialogShell: ({
    open,
    title,
    children,
  }: {
    open: boolean
    title: string
    children: React.ReactNode
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}))

import { Auth } from './Auth'

describe('Auth', () => {
  afterEach(() => cleanup())

  it('shows the data-handling disclosure before login', () => {
    render(<Auth />)

    expect(
      screen.getByText('値段と内容量を記録して、店頭で前の値段と比べられます。'),
    ).toBeTruthy()
    expect(screen.queryByText(/機能 B/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'データの取り扱い' }))

    expect(screen.getByTestId(DATA_HANDLING_DISCLOSURE_TEST_ID)).toBeTruthy()
    expect(
      screen.getByText(/本アプリからGoogle Geminiへのデータ送信は行いません/),
    ).toBeTruthy()
  })
})
