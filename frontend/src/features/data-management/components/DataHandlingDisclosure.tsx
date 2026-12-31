import { useState } from 'react'
import { DataHandlingDialog } from './DataHandlingDialog'

/** ログイン前の画面に置くリンク。ログイン後はサイドバーとアカウントメニューから開く */
export function DataHandlingDisclosure({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        データの取り扱い
      </button>
      <DataHandlingDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}
