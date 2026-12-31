type Option<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  label: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  size?: 'md' | 'sm'
  className?: string
}

/** 2〜3個から1つを選ぶ切り替え。選択中の面が、選んだ項目まで滑って動く */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: Props<T>) {
  const activeIndex = options.findIndex((option) => option.value === value)
  return (
    <div
      role="group"
      aria-label={label}
      className={`relative grid rounded-lg bg-[var(--rm-surface-strong)] p-1 ${className}`}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 rounded-md bg-[var(--rm-surface)] shadow-[var(--rm-shadow-raised)] transition-transform duration-200 ease-out"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`relative whitespace-nowrap rounded-md px-3 font-bold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)] ${
            size === 'sm'
              ? 'min-h-9 text-xs lg:min-h-7'
              : 'min-h-10 text-sm lg:min-h-8'
          } ${
            option.value === value
              ? 'text-[var(--rm-primary)]'
              : 'text-[var(--rm-text-secondary)] hover:text-[var(--rm-text-primary)]'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
