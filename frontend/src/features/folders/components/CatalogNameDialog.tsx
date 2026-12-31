import { useState, type FormEvent } from 'react'
import { Modal } from '@/components/Modal'
import { Button } from '@/components/ui/Button'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { toUserMessage } from '@/lib/userError'
import { FolderNameFields } from './FolderNameFields'

export type CatalogNameTarget = {
  kind: 'folder' | 'store'
  /** 追加のときは null */
  id: string | null
  name: string
  reading: string
}

type Props = {
  target: CatalogNameTarget
  onClose: () => void
  /** 失敗したら例外を投げる。入力を残したままエラーを出す */
  onSave: (name: string, reading: string) => Promise<void>
}

/** フォルダと店の追加・名前変更。保存するまで何も作らない */
export function CatalogNameDialog({ target, onClose, onSave }: Props) {
  const [name, setName] = useState(target.name)
  const [reading, setReading] = useState(target.reading)
  const [readingExpanded, setReadingExpanded] = useState(target.reading !== '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isFolder = target.kind === 'folder'
  const noun = isFolder ? 'フォルダ' : '店'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await onSave(name, reading)
    } catch (err) {
      setError(toUserMessage(err, '保存に失敗しました。'))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={target.id == null ? `${noun}を追加` : `${noun}の名前を変更`}
      open
      onClose={busy ? () => {} : onClose}
    >
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        {isFolder ? (
          <>
            <p className="text-sm text-[var(--rm-text-secondary)] [word-break:auto-phrase]">
              鶏むね、牛乳など、値段を比べたい品目ごとに作ります。読み仮名を付けると、ひらがなの検索と名前順に使われます。
            </p>
            <FolderNameFields
              name={name}
              reading={reading}
              readingExpanded={readingExpanded}
              disabled={busy}
              onNameChange={setName}
              onReadingChange={setReading}
              onReadingExpandedChange={setReadingExpanded}
              actions={null}
            />
          </>
        ) : (
          <label className="block space-y-1">
            <span className="text-sm text-[var(--rm-text-secondary)]">
              店名
            </span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rm-field w-full px-3 py-2 text-sm"
              autoFocus
              disabled={busy}
            />
          </label>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            キャンセル
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            {busy ? '保存中...' : '保存する'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
