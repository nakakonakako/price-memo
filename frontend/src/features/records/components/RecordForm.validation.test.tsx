// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RecordForm } from './RecordForm'

vi.mock('@/components/FolderField', () => ({ FolderField: () => null }))
vi.mock('@/components/StoreField', () => ({
  StoreField: ({
    onChange,
    value,
  }: {
    onChange: (v: string) => void
    value: string
  }) => (
    <input
      aria-label="店名"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}))

const alerts = () => screen.queryAllByRole('alert').map((el) => el.textContent)

describe('RecordForm validation', () => {
  afterEach(cleanup)

  it('shows its own messages instead of the browser bubble, and clears them per field', () => {
    const onSubmit = vi.fn()
    const { container } = render(
      <RecordForm folderId="folder-a" folderName="牛乳" onSubmit={onSubmit} />,
    )
    expect(container.querySelector('form')?.noValidate).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '追加する' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(alerts()).toEqual(['店を入力してください', '未入力です', '未入力です'])

    fireEvent.change(screen.getByLabelText('店名'), {
      target: { value: '店A' },
    })
    expect(alerts()).toEqual(['未入力です', '未入力です'])
  })

  it('never records a blank price as 0 yen', () => {
    const onSubmit = vi.fn()
    render(
      <RecordForm
        folderId="folder-a"
        initial={{
          recorded_at: '2026-01-15',
          store_name: '店A',
          price: '',
          amount: '0',
          unit: 'g',
          note: '',
        }}
        onSubmit={onSubmit}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '追加する' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(alerts()).toEqual(['0より大きい数で入力', '未入力です'])
  })

  it('starts with the most used unit until another one is chosen', () => {
    const onSubmit = vi.fn()
    const props = {
      folderId: 'folder-a',
      initial: {
        recorded_at: '2026-01-15',
        store_name: '店A',
        price: '100',
        amount: '2',
        unit: 'g',
        note: '',
      },
      onSubmit,
    }
    const submittedUnit = () => {
      fireEvent.click(screen.getByRole('button', { name: '追加する' }))
      return onSubmit.mock.lastCall?.[0].unit
    }
    const { rerender } = render(<RecordForm {...props} autoUnit />)
    expect(submittedUnit()).toBe('g')

    // 店から追加するときは、品目を選んだあとに単位が決まる
    rerender(<RecordForm {...props} autoUnit preferredUnits={['個', 'g']} />)
    expect(submittedUnit()).toBe('個')

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ml' } })
    rerender(<RecordForm {...props} autoUnit preferredUnits={['g']} />)
    expect(submittedUnit()).toBe('ml')
  })
})
