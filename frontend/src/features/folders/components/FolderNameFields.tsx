import type { ReactNode } from 'react'
import { Plus, X } from 'lucide-react'

type Props = {
  name: string
  reading: string
  readingExpanded: boolean
  disabled: boolean
  onNameChange: (value: string) => void
  onReadingChange: (value: string) => void
  onReadingExpandedChange: (expanded: boolean) => void
  actions: ReactNode
}

const fieldClass =
  'min-w-0 w-full rm-field px-3 py-2 text-sm disabled:opacity-50'

const rowSecondaryMinH = 'min-h-[2.125rem]'

/** Controlled name fields; visibility state never changes the supplied value. */
export function FolderNameFields({
  name,
  reading,
  readingExpanded,
  disabled,
  onNameChange,
  onReadingChange,
  onReadingExpandedChange,
  actions,
}: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="block space-y-1">
        <span className="text-sm text-[var(--rm-text-secondary)]">品目名</span>
        <input
          type="text"
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="鶏むね肉"
          className={fieldClass}
          autoFocus
          disabled={disabled}
        />
      </label>
      <div className={`flex min-w-0 items-center gap-1 ${rowSecondaryMinH}`}>
        <div className={`flex min-w-0 flex-1 items-center ${rowSecondaryMinH}`}>
          {readingExpanded ? (
            <div className={`relative min-w-0 flex-1 ${rowSecondaryMinH}`}>
              <input
                type="text"
                aria-label="読み仮名（任意）"
                value={reading}
                onChange={(event) => onReadingChange(event.target.value)}
                placeholder="読み仮名（任意）"
                className={`${fieldClass} pr-9`}
                disabled={disabled}
              />
              {reading !== '' ? (
                <button
                  type="button"
                  onClick={() => onReadingChange('')}
                  disabled={disabled}
                  aria-label="読み仮名をクリア"
                  className="absolute right-0.5 top-1/2 inline-flex h-7 w-7 shrink-0 -translate-y-1/2 items-center justify-center rounded-md text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] disabled:opacity-50"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onReadingExpandedChange(true)}
              disabled={disabled}
              title="ひらがなでの検索と、名前順の並びに使います"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm font-bold text-[var(--rm-primary)] hover:bg-[var(--rm-surface-muted)] disabled:opacity-50"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              読み仮名を追加
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center">{actions}</div>
      </div>
    </div>
  )
}
