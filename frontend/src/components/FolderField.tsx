import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  filterFolders,
  findFolderByName,
} from '@/features/folders/api/foldersApi'
import type { PriceFolder } from '@/features/folders/types'
import { useCandidateKeys } from '@/hooks/useCandidateKeys'
import { toUserMessage } from '@/lib/userError'
import { CandidateList } from './CandidateList'

type Props = {
  folders: PriceFolder[]
  folderId: string
  onFolderChange: (id: string) => void
  onCreateFolder: (name: string) => Promise<PriceFolder>
  disabled?: boolean
  required?: boolean
  className?: string
  placeholder?: string
}

export function FolderField({
  folders,
  folderId,
  onFolderChange,
  onCreateFolder,
  disabled,
  required,
  className = '',
  placeholder = '品目名を入力',
}: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [pinned, setPinned] = useState<PriceFolder | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const registerLockRef = useRef(false)
  const foldersRef = useRef(folders)
  useEffect(() => {
    foldersRef.current = folders
  }, [folders])

  const selectedFromProps = folders.find((f) => f.id === folderId) ?? null
  const selected =
    selectedFromProps ?? (pinned && pinned.id === folderId ? pinned : null)
  const selectedLabel = selected ? selected.name : ''

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return
      // iPhone では外を押しても欄から離れないので、離して閉じる
      inputRef.current?.blur()
      setOpen(false)
    }
    // ダイアログの中では mousedown が上まで届かないので、先に受け取る
    document.addEventListener('mousedown', onDoc, true)
    return () => document.removeEventListener('mousedown', onDoc, true)
  }, [open])

  // 選べていない文字も、消さずに残して気づけるようにする
  const displayedQuery = open || !selected ? query : selectedLabel
  const filtered = useMemo(
    () => filterFolders(folders, displayedQuery),
    [folders, displayedQuery],
  )
  const exact = findFolderByName(folders, displayedQuery)
  const trimmedQuery = displayedQuery.trim()
  const showRegister = trimmedQuery.length > 0 && !exact && !registering

  const fieldClass = className || 'w-full rm-field px-3 py-2 text-sm'

  const pickAt = (index: number) => {
    if (index < filtered.length) selectFolder(filtered[index])
    else void registerNew()
  }
  const { activeIndex, resetActive, handleKeyDown, comboboxProps } =
    useCandidateKeys({
      listId,
      count: filtered.length + (showRegister ? 1 : 0),
      open,
      setOpen,
      onPick: pickAt,
    })

  const leaveField = () => {
    setOpen(false)
    resetActive()
    if (open && showRegister) {
      setFieldError('候補から選ぶか、「品目に追加」を押してください。')
    }
  }

  const selectFolder = (folder: PriceFolder) => {
    if (!foldersRef.current.some((f) => f.id === folder.id)) {
      foldersRef.current = [...foldersRef.current, folder]
    }
    setPinned(folder)
    onFolderChange(folder.id)
    setQuery(folder.name)
    setOpen(false)
    setFieldError(null)
    resetActive()
  }

  const registerNew = async () => {
    if (!trimmedQuery || registerLockRef.current) return
    const existing = findFolderByName(foldersRef.current, trimmedQuery)
    if (existing) {
      selectFolder(existing)
      return
    }
    registerLockRef.current = true
    setRegistering(true)
    setFieldError(null)
    try {
      const created = await onCreateFolder(trimmedQuery)
      selectFolder(created)
    } catch (err) {
      const latestMatch = findFolderByName(foldersRef.current, trimmedQuery)
      if (latestMatch) {
        selectFolder(latestMatch)
        return
      }
      setFieldError(toUserMessage(err, '品目の追加に失敗しました。'))
    } finally {
      registerLockRef.current = false
      setRegistering(false)
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) leaveField()
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={displayedQuery}
        onChange={(e) => {
          const typed = e.target.value
          setQuery(typed)
          setOpen(true)
          setFieldError(null)
          resetActive()
          // 打った名前と同じ品目があれば、候補を押さなくても選ぶ
          const found = findFolderByName(folders, typed) ?? null
          setPinned(found)
          if ((found?.id ?? '') !== folderId) onFolderChange(found?.id ?? '')
        }}
        onFocus={() => {
          setQuery(displayedQuery)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (handleKeyDown(e)) return
          if (e.key === 'Enter' && showRegister) {
            e.preventDefault()
            void registerNew()
          }
        }}
        placeholder={placeholder}
        disabled={disabled || registering}
        required={required}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className={fieldClass}
        {...comboboxProps}
      />
      {open && !disabled && (
        <CandidateList
          id={listId}
          label="品目の候補"
          candidates={filtered.map((folder) => ({
            key: folder.id,
            label: folder.name,
          }))}
          action={
            showRegister
              ? { key: 'register', label: `「${trimmedQuery}」を品目に追加` }
              : null
          }
          activeIndex={activeIndex}
          onPick={pickAt}
          message={
            filtered.length > 0 || showRegister
              ? null
              : '品目がまだありません。品目名を入力すると追加できます。'
          }
        />
      )}
      {fieldError && (
        <p className="mt-1 text-xs text-[var(--rm-danger)]">{fieldError}</p>
      )}
    </div>
  )
}
