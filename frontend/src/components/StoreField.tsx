import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  createStore,
  filterStores,
  findStoreByName,
  getStoresCached,
  getStoresCacheEpoch,
  peekStoresCache,
  upsertStoresCache,
} from '@/features/stores/api/storesApi'
import { subscribeStoresCacheRefresh } from '@/features/stores/api/storesCache'
import type { PriceStore } from '@/features/stores/types'
import { subscribeCatalogRevisions } from '@/lib/catalogSync'
import { X } from 'lucide-react'
import { useCandidateKeys } from '@/hooks/useCandidateKeys'
import { toUserMessage } from '@/lib/userError'
import { CandidateList } from './CandidateList'

type Props = {
  /** 見出しの label と結ぶとき */
  id?: string
  value: string
  onChange: (name: string) => void
  disabled?: boolean
  required?: boolean
  className?: string
  placeholder?: string
  /**
   * true … 打った名前がそのまま値になる。未登録の店は記録するときに追加される
   * false … 既存店の選択のみ（比較店など）
   */
  allowRegister?: boolean
  /** 指定時は店マスタではなくこの名前だけを候補にする（検索は従来どおり kanaSearch） */
  candidateNames?: readonly string[]
  /** true のとき入力欄右端にクリアボタン（文字があるときのみ） */
  clearable?: boolean
  /** clearable 時の accessible name */
  clearAriaLabel?: string
  /** clearable 時、クリアボタンの hover/focus 見た目を入力枠内に収める（比較店向け） */
  clearFitsInput?: boolean
  /** 候補を下の内容に重ねず、押し下げて出す。はみ出しが切れる枠の下端に置くとき */
  listInFlow?: boolean
}

export function StoreField({
  id,
  value,
  onChange,
  disabled,
  required,
  className = '',
  placeholder = '店名を入力',
  allowRegister = true,
  candidateNames,
  clearable = false,
  clearAriaLabel = '消す',
  clearFitsInput = false,
  listInFlow = false,
}: Props) {
  const [stores, setStores] = useState<PriceStore[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(value)
  const [open, setOpen] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const candidateStores = useMemo((): PriceStore[] | null => {
    if (candidateNames == null) return null
    return candidateNames.map((name, index) => ({
      id: `candidate:${index}:${name}`,
      user_id: '',
      name,
      created_at: '',
    }))
  }, [candidateNames])

  useEffect(() => {
    if (candidateNames != null) return
    let cancelled = false
    const unsubscribe = subscribeCatalogRevisions(() => {
      const current = peekStoresCache()
      if (current) setStores(current)
    })
    const unsubscribeRealtimeRefresh = subscribeStoresCacheRefresh(setStores)
    getStoresCached()
      .then((nextStores) => {
        if (!cancelled) setStores(peekStoresCache() ?? nextStores)
      })
      .catch(() => {
        /* optional */
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
      unsubscribe()
      unsubscribeRealtimeRefresh()
    }
  }, [candidateNames])

  const listStores = candidateStores ?? stores
  const listLoading = candidateStores ? false : loading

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

  const displayedQuery = open ? query : value
  const filtered = useMemo(
    () => filterStores(listStores, displayedQuery),
    [listStores, displayedQuery],
  )
  const exact = findStoreByName(listStores, displayedQuery)
  const trimmedQuery = displayedQuery.trim()
  const showRegister =
    allowRegister &&
    trimmedQuery.length > 0 &&
    !exact &&
    !listLoading &&
    !registering

  const showClear =
    clearable && !disabled && !registering && displayedQuery.length > 0

  const defaultFieldClass = 'w-full rm-field px-3 py-2 text-sm'
  const fieldClass = className || defaultFieldClass
  const useClearInset = clearable && clearFitsInput
  const inputClass = useClearInset
    ? `${fieldClass} min-h-0 border-0 bg-transparent py-2 outline-none focus:border-0 focus:ring-0${showClear ? ' pr-11' : ''}`
    : `${fieldClass}${showClear ? ' pr-11' : ''}`
  const clearInsetWrapClass =
    'relative flex w-full min-h-11 items-stretch overflow-hidden rounded-md border border-[var(--rm-border-field)] lg:min-h-9 bg-[var(--rm-surface)] focus-within:border-[var(--rm-focus)]'

  const pickAt = (index: number) => {
    if (index < filtered.length) pick(filtered[index].name)
    else void registerNew()
  }
  const { activeIndex, resetActive, handleKeyDown, comboboxProps } =
    useCandidateKeys({
      listId,
      count: listLoading ? 0 : filtered.length + (showRegister ? 1 : 0),
      open,
      setOpen,
      onPick: pickAt,
    })

  /** 欄を離れたら候補を閉じ、表記ゆれは登録済みの店名にそろえる */
  const leaveField = () => {
    setOpen(false)
    resetActive()
    if (open && exact && exact.name !== value) onChange(exact.name)
  }

  const pick = (name: string) => {
    onChange(name)
    setQuery(name)
    setOpen(false)
    setFieldError(null)
    resetActive()
  }

  const clearSelection = (e: ReactMouseEvent | ReactPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setQuery('')
    onChange('')
    setFieldError(null)
    // 消したらすぐ選び直せるよう、候補を開いて入力欄に戻す
    setOpen(true)
    inputRef.current?.focus()
  }

  const registerNew = async () => {
    if (!trimmedQuery) return
    const epoch = getStoresCacheEpoch()
    setRegistering(true)
    setFieldError(null)
    try {
      const created = await createStore(trimmedQuery)
      upsertStoresCache(created, epoch)
      pick(created.name)
    } catch (err) {
      setFieldError(toUserMessage(err, '店の追加に失敗しました。'))
    } finally {
      setRegistering(false)
    }
  }

  const emptyMessage = listLoading
    ? '読み込み中...'
    : filtered.length > 0 || showRegister
      ? null
      : listStores.length > 0
        ? '一致する店がありません。'
        : candidateStores
          ? '記録のある店がありません。'
          : '店がまだありません。店名を入力すると追加できます。'

  const clearButton = showClear ? (
    <button
      type="button"
      data-no-trash-drag
      aria-label={clearAriaLabel}
      className={
        useClearInset
          ? 'absolute inset-y-0 right-0 inline-flex w-11 shrink-0 items-center justify-center rounded-none text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rm-focus)]'
          : 'absolute right-0 top-1/2 inline-flex h-11 w-11 shrink-0 -translate-y-1/2 items-center justify-center rounded-md text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]'
      }
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={clearSelection}
    >
      <X aria-hidden="true" className="h-4 w-4" />
    </button>
  ) : null

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) leaveField()
      }}
    >
      <div className={useClearInset ? clearInsetWrapClass : 'relative'}>
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={displayedQuery}
          onChange={(e) => {
            const typed = e.target.value
            setQuery(typed)
            setOpen(true)
            resetActive()
            if (allowRegister || !typed.trim()) onChange(typed.trim() && typed)
            else {
              const found = findStoreByName(listStores, typed)
              if (found) onChange(found.name)
            }
          }}
          onFocus={() => setOpen(true)}
          // 選んだ直後は入力欄に残ったままなので、押し直しでも開く
          onClick={() => setOpen(true)}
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
          className={inputClass}
          {...comboboxProps}
        />
        {clearButton}
      </div>
      {open && !disabled && (
        <CandidateList
          id={listId}
          label="店の候補"
          candidates={
            listLoading
              ? []
              : filtered.map((store) => ({ key: store.id, label: store.name }))
          }
          action={
            showRegister
              ? { key: 'register', label: `「${trimmedQuery}」を店に追加` }
              : null
          }
          activeIndex={activeIndex}
          onPick={pickAt}
          message={emptyMessage}
          inFlow={listInFlow}
        />
      )}
      {fieldError && (
        <p className="mt-1 text-xs text-[var(--rm-danger)]">{fieldError}</p>
      )}
    </div>
  )
}
