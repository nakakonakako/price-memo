type Props = { children?: string }

export function LoadingMessage({ children = '読み込み中...' }: Props) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 py-12 text-sm font-bold text-[var(--rm-text-secondary)]"
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--rm-primary)] border-t-transparent"
      />
      <p>{children}</p>
    </div>
  )
}
