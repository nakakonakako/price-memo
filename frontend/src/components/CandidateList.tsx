import type { ReactNode } from 'react'
import { candidateOptionId } from '@/hooks/useCandidateKeys'

export type Candidate = { key: string; label: ReactNode }

type Props = {
  id: string
  label: string
  candidates: Candidate[]
  /** 最後に添える「〇〇を追加」 */
  action?: Candidate | null
  /** 矢印キーで選んでいる位置（action は候補の次）。なければ -1 */
  activeIndex: number
  onPick: (index: number) => void
  /** 出せる候補がないときの一言 */
  message?: string | null
  /** 下の内容に重ねず、押し下げて出す */
  inFlow?: boolean
}

/** 店や品目の入力欄の下に出す候補。キーの操作は useCandidateKeys が受け持つ */
export function CandidateList({
  id,
  label,
  candidates,
  action = null,
  activeIndex,
  onPick,
  message = null,
  inFlow = false,
}: Props) {
  const option = (candidate: Candidate, index: number, className: string) => (
    <li
      key={candidate.key}
      id={candidateOptionId(id, index)}
      role="option"
      aria-selected={index === activeIndex}
      ref={(el) => {
        if (index === activeIndex) el?.scrollIntoView?.({ block: 'nearest' })
      }}
      className={`cursor-pointer px-3 py-2 text-left text-sm text-[var(--rm-text-primary)] hover:bg-[var(--rm-surface-muted)] ${
        index === activeIndex
          ? 'bg-[var(--rm-surface-muted)]'
          : 'bg-[var(--rm-surface)]'
      } ${className}`}
      onClick={(e) => {
        // 見出しの label の中にあるので、欄がもう一度押されたことにしない
        e.preventDefault()
        onPick(index)
      }}
    >
      {candidate.label}
    </li>
  )

  return (
    <div
      data-no-trash-drag
      // 押しても入力欄から離れないようにする
      onMouseDown={(e) => e.preventDefault()}
      className={`${inFlow ? '' : 'absolute left-0 right-0 top-full z-40'} mt-1 overflow-hidden rounded-md border border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] shadow-[var(--rm-shadow-popover)]`}
    >
      {message && (
        <p className="px-3 py-2 text-sm text-[var(--rm-text-muted)]">
          {message}
        </p>
      )}
      {(candidates.length > 0 || action) && (
        <ul
          id={id}
          role="listbox"
          aria-label={label}
          className="max-h-52 overflow-y-auto"
        >
          {candidates.map((candidate, index) => option(candidate, index, ''))}
          {action &&
            option(
              action,
              candidates.length,
              'sticky bottom-0 border-t border-[var(--rm-border-subtle)]',
            )}
        </ul>
      )}
    </div>
  )
}
