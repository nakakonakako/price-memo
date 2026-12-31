import type { LucideIcon } from 'lucide-react'

type Props = {
  Icon: LucideIcon
  /** 読み上げとマウスを置いたときの説明に使う */
  label: string
  onClick: () => void
  disabled?: boolean
  tone?: 'default' | 'primary' | 'danger'
}

/** 一覧の行や見出しの右に置く、アイコンだけのボタン */
export function IconButton({
  Icon,
  label,
  onClick,
  disabled,
  tone = 'default',
}: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)] disabled:opacity-50 lg:h-9 lg:w-9 ${
        tone === 'danger'
          ? 'text-[var(--rm-text-secondary)] hover:bg-[var(--rm-danger-subtle)] hover:text-[var(--rm-danger)]'
          : tone === 'primary'
            ? 'text-[var(--rm-primary)] hover:bg-[var(--rm-primary-subtle)]'
            : 'text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] hover:text-[var(--rm-primary)]'
      }`}
    >
      <Icon aria-hidden="true" className="h-5 w-5 lg:h-4 lg:w-4" />
    </button>
  )
}
