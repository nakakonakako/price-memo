import { useCallback, useRef, useState } from 'react'
import { DialogShell } from '@/components/DialogShell'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import { getCurrentAuthUserId } from '@/lib/authIdentity'
import { invalidateStoresCache } from '@/features/stores/api/storesCache'
import { resetCatalogSync } from '@/lib/catalogSync'
import { supabase } from '@/lib/supabase'

type Props = {
  open: boolean
  onClose: () => void
  onDataDeleted: () => void
}

export function DataDeletionDialog({ open, onClose, onDataDeleted }: Props) {
  const { session } = useAuth()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  const deleteData = async () => {
    if (inFlight.current || !session?.user.id) return

    inFlight.current = true
    const userIdAtStart = session.user.id
    setIsDeleting(true)
    setError(null)

    try {
      const { error: rpcError } = await supabase.rpc(
        'delete_my_price_memo_data',
      )
      if (rpcError) throw rpcError

      if (getCurrentAuthUserId() !== userIdAtStart) return

      invalidateStoresCache()
      resetCatalogSync()
      setConfirmationOpen(false)
      onDataDeleted()
    } catch {
      if (getCurrentAuthUserId() === userIdAtStart) {
        setError('削除できませんでした。時間をおいて、もう一度お試しください。')
      }
    } finally {
      inFlight.current = false
      if (getCurrentAuthUserId() === userIdAtStart) setIsDeleting(false)
    }
  }

  const cancelConfirmation = useCallback(() => setConfirmationOpen(false), [])

  return (
    <>
      <DialogShell
        // 確認を出している間の Esc は、確認だけを閉じる
        open={open && !confirmationOpen}
        onClose={onClose}
        title="データの削除"
        titleId="data-deletion-title"
      >
        <h3 className="font-bold text-[var(--rm-text-primary)]">
          単価メモのデータ
        </h3>
        <p className="mt-1 text-sm leading-6 text-[var(--rm-text-secondary)]">
          フォルダ、価格の記録、買い物メモ、店の名前をすべて削除します。アカウントは残り、そのまま使えます。
        </p>
        <Button
          variant="danger"
          className="mt-3 border border-[var(--rm-danger-border)]"
          onClick={() => {
            setError(null)
            setConfirmationOpen(true)
          }}
        >
          データを削除する
        </Button>
      </DialogShell>
      <ConfirmDialog
        isOpen={open && confirmationOpen}
        title="データをすべて削除しますか？"
        message={
          <>
            <p>単価メモに記録したデータがすべて消えます。元に戻せません。</p>
            {error && (
              <p role="alert" className="mt-3 text-[var(--rm-danger)]">
                {error}
              </p>
            )}
          </>
        }
        confirmLabel={isDeleting ? '削除中...' : '削除する'}
        tone="danger"
        isBusy={isDeleting}
        onConfirm={() => void deleteData()}
        onCancel={cancelConfirmation}
      />
    </>
  )
}
