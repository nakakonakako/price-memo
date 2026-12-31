import { createPortal } from 'react-dom'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useBackToClose } from '@/hooks/useBackToClose'
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useVisualViewportOverlay } from '@/hooks/useVisualViewportOverlay'

export type DialogShellWidth = 'default' | 'wide'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  zIndexClass?: string
  titleId?: string
  /** `wide` is for long-form disclosure (~720px on desktop). Default keeps `max-w-lg`. */
  width?: DialogShellWidth
}

export function DialogShell({
  open,
  onClose,
  title,
  children,
  zIndexClass = 'z-[80]',
  titleId = 'dialog-title',
  width = 'default',
}: Props) {
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const overlayRef = useRef<HTMLDivElement>(null)

  useBackToClose(open, onClose)
  useBodyScrollLock(open, { touchGuard: !isMobile })
  useVisualViewportOverlay(overlayRef, open && !isMobile)

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  if (!open) return null

  const content = (
    <>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--rm-border-subtle)] py-1.5 pl-4 pr-1.5 lg:pl-6">
        <h2
          id={titleId}
          className="text-lg font-bold text-[var(--rm-text-primary)]"
        >
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>
      <div
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 lg:px-6 lg:py-5"
        data-scroll-lock-scrollable
      >
        {children}
      </div>
    </>
  )

  if (isMobile) {
    return createPortal(
      <div
        className={`fixed inset-0 ${zIndexClass} flex flex-col bg-[var(--rm-surface)]`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {content}
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div
      ref={overlayRef}
      className={`fixed left-0 ${zIndexClass} flex items-center justify-center overscroll-none p-3`}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onTouchMove={(e) => {
        if (e.target === e.currentTarget) e.preventDefault()
      }}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[var(--rm-scrim)]"
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`rm-pop relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[var(--rm-radius-panel)] border border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] shadow-[var(--rm-shadow-popover)] ${
          width === 'wide' ? 'max-w-[720px]' : 'max-w-lg'
        }`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {content}
      </div>
    </div>,
    document.body,
  )
}
