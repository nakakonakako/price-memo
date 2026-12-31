import { useCallback, useRef, useState } from 'react'
import { DialogShell } from '@/components/DialogShell'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import { invalidateStoresCache } from '@/features/stores/api/storesCache'
import { resetCatalogSync } from '@/lib/catalogSync'
import { supabase } from '@/lib/supabase'

type Target = 'data' | 'account'

type TargetDefinition = {
  rpc: string
  title: string
  description: string
  button: string
  confirmTitle: string
  confirmMessage: string
}

const TARGETS: Record<Target, TargetDefinition> = {
  data: {
    rpc: 'delete_my_price_memo_data',
    title: '単価メモのデータ',
    description:
      'フォルダ、値段の記録、買い物メモ、店の名前を削除します。アカウントは残り、そのまま使えます。',
    button: 'データを削除する',
    confirmTitle: 'データをすべて削除しますか？',
    confirmMessage:
      '単価メモに記録したデータがすべて消えます。元に戻せません。',
  },
  account: {
    rpc: 'delete_my_account',
    title: 'アカウント',
    description: 'アカウントと、記録したデータをすべて削除します。',
    button: 'アカウントを削除する',
    confirmTitle: 'アカウントを削除しますか？',
    confirmMessage:
      'アカウントと、記録したデータがすべて消えます。元に戻せません。',
  },
}

type Props = {
  open: boolean
  onClose: () => void
  /** データの削除後。画面に残った古いデータを読み直す */
  onDataDeleted: () => void
  /** アカウントの削除後。この端末のログイン情報を消す */
  onAccountDeleted: () => void
}

export function DataDeletionDialog({
  open,
  onClose,
  onDataDeleted,
  onAccountDeleted,
}: Props) {
  const { session } = useAuth()
  const [target, setTarget] = useState<Target | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const inFlight = useRef(false)

  const deleteTarget = async () => {
    if (!target || inFlight.current || !session?.user.id) return

    inFlight.current = true
    const userIdAtStart = session.user.id
    setIsDeleting(true)
    setHasFailed(false)

    try {
      const { error } = await supabase.rpc(TARGETS[target].rpc)
      if (error) throw error

      if (getCurrentAuthUserId() !== userIdAtStart) return

      invalidateStoresCache()
      resetCatalogSync()
      setTarget(null)
      if (target === 'account') onAccountDeleted()
      else onDataDeleted()
    } catch {
      if (getCurrentAuthUserId() === userIdAtStart) setHasFailed(true)
    } finally {
      inFlight.current = false
      if (getCurrentAuthUserId() === userIdAtStart) setIsDeleting(false)
    }
  }

  const cancelConfirmation = useCallback(() => setTarget(null), [])

  return (
    <>
      <DialogShell
        // 確認を出している間の Esc は、確認だけを閉じる
        open={open && target === null}
        onClose={onClose}
        title="データの削除"
        titleId="data-deletion-title"
      >
        <div className="divide-y divide-[var(--rm-border-subtle)]">
          {(['data', 'account'] as const).map((key) => (
            <section key={key} className="py-5 first:pt-0 last:pb-0">
              <h3 className="font-bold text-[var(--rm-text-primary)]">
                {TARGETS[key].title}
              </h3>
              <p className="mt-1 text-sm leading-6 text-[var(--rm-text-secondary)]">
                {TARGETS[key].description}
              </p>
              <Button
                variant="danger"
                className="mt-3 border border-[var(--rm-danger-border)]"
                onClick={() => {
                  setHasFailed(false)
                  setTarget(key)
                }}
              >
                {TARGETS[key].button}
              </Button>
            </section>
          ))}
        </div>
      </DialogShell>
      {target && (
        <ConfirmDialog
          isOpen={open}
          title={TARGETS[target].confirmTitle}
          message={
            <>
              <p>{TARGETS[target].confirmMessage}</p>
              {target === 'account' && (
                <p className="mt-3">
                  別のアプリ「
                  <a
                    href="https://receipt.avantgardechan.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-sm text-[var(--rm-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]"
                  >
                    AI家計簿
                  </a>
                  」（レシートやカード明細を記録するアプリ）も使っている場合は、そちらのデータも消えます。
                </p>
              )}
              {hasFailed && (
                <p role="alert" className="mt-3 text-[var(--rm-danger)]">
                  削除できませんでした。時間をおいて、もう一度お試しください。
                </p>
              )}
            </>
          }
          confirmLabel={isDeleting ? '削除中...' : '削除する'}
          tone="danger"
          isBusy={isDeleting}
          onConfirm={() => void deleteTarget()}
          onCancel={cancelConfirmation}
        />
      )}
    </>
  )
}
