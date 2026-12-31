import { DialogShell } from '@/components/DialogShell'
import { DataHandlingDisclosureContent } from './DataHandlingDisclosureContent'

type Props = {
  open: boolean
  onClose: () => void
}

export function DataHandlingDialog({ open, onClose }: Props) {
  return (
    <DialogShell
      open={open}
      onClose={onClose}
      title="データの取り扱い"
      titleId="data-handling-disclosure-title"
      width="wide"
    >
      <DataHandlingDisclosureContent />
    </DialogShell>
  )
}
