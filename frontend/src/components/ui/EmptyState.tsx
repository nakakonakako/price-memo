import type { ReactNode } from 'react'

type Props = {
  title: string
  /** 次に何をすればよいかを1〜2文で書く */
  children?: ReactNode
  action?: ReactNode
}

/** データがないときの表示。画面の使い方が分かるよう、次の操作もここに置く */
export function EmptyState({ title, children, action }: Props) {
  return (
    <div className="flex flex-col items-center rounded-[var(--rm-radius-panel)] border border-dashed border-[var(--rm-border)] bg-[var(--rm-surface-subtle)] px-4 py-10 text-center">
      <p className="font-bold text-[var(--rm-text-primary)]">{title}</p>
      {children && (
        <p className="mt-2 max-w-md text-sm leading-6 text-[var(--rm-text-secondary)] [word-break:auto-phrase]">
          {children}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
