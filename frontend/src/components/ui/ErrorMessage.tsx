import type { ReactNode } from 'react'

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-[var(--rm-danger-border)] bg-[var(--rm-danger-subtle)] px-3 py-2 text-sm text-[var(--rm-danger)]"
    >
      {children}
    </p>
  )
}
