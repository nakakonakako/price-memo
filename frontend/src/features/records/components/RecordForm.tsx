import { useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { DateInput } from '@/components/DateInput'
import { FolderField } from '@/components/FolderField'
import { StoreField } from '@/components/StoreField'
import type { PriceFolder } from '@/features/folders/types'
import type { PriceRecordInput, PriceUnit } from '../types'
import {
  formatYen,
  perHundredPrice,
  unitLabel,
  unitPrice,
} from '../utils/unitPrice'
import { UnitField } from './UnitField'
import { toUserMessage } from '@/lib/userError'
import {
  emptyRecordForm,
  parseRecordForm,
  validateRecordForm,
  type RecordFormErrors,
  type RecordFormState,
} from './recordFormUtils'

type FolderOption = { id: string; label: string }

type FolderPickerProps = {
  folders: PriceFolder[]
  folderId: string
  onFolderChange: (id: string) => void
  onCreateFolder: (name: string) => Promise<PriceFolder>
  foldersBusy?: boolean
}

type Props = {
  folderId: string
  folderName?: string
  folderOptions?: FolderOption[]
  /** Store name fixed for store-origin record create (hides store field). */
  fixedStoreName?: string
  /** Inline folder search/create for store-origin record create. */
  folderPicker?: FolderPickerProps
  /** この品目で使われている単位。多い順 */
  preferredUnits?: PriceUnit[]
  /** 単位を選ぶまでは、一番使われている単位にしておく */
  autoUnit?: boolean
  busy?: boolean
  submitLabel?: string
  mode?: 'create' | 'edit'
  initial?: RecordFormState
  /** Folder-tab create: on narrow viewports show price before quantity/unit (DOM + tab order). */
  mobilePriceBeforeQuantity?: boolean
  onSubmit: (input: PriceRecordInput) => void | Promise<void>
  onCancel?: () => void
  /** 編集中の記録を消す。確認は呼び出し側で出す */
  onDelete?: () => void
}

/**
 * 見出しと入力欄。不備は見出しの横に出す。
 * 入力欄の下に出すと、店や品目の候補と重なって選べなくなるため。
 */
function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <label
      data-invalid={error ? true : undefined}
      className={`block min-w-0 space-y-1 ${
        error ? '[&_.rm-field]:border-[var(--rm-danger)]' : ''
      }`}
    >
      <span className="flex items-baseline justify-between gap-1 text-sm text-[var(--rm-text-secondary)]">
        {label}
        {error && (
          <span
            role="alert"
            className="whitespace-nowrap text-xs font-bold text-[var(--rm-danger)]"
          >
            {error}
          </span>
        )}
      </span>
      {children}
    </label>
  )
}

function focusFirstInvalid(formElement: HTMLFormElement) {
  const inputs = [
    ...formElement.querySelectorAll<HTMLElement>('[data-invalid] input'),
  ]
  // 値段の欄は画面幅ごとに2つあるので、見えているほうを選ぶ
  const visible = inputs.find((input) => input.getClientRects().length > 0)
  visible?.focus()
}

export function RecordForm({
  folderId,
  folderName,
  folderOptions,
  fixedStoreName,
  folderPicker,
  preferredUnits = [],
  autoUnit = false,
  busy,
  submitLabel,
  mode = 'create',
  initial,
  mobilePriceBeforeQuantity = false,
  onSubmit,
  onCancel,
  onDelete,
}: Props) {
  const isEdit = mode === 'edit'
  const [folderSelection, setFolderSelection] = useState({
    folderId,
    selectedFolderId: folderId,
  })
  const selectedFolderId =
    folderSelection.folderId === folderId
      ? folderSelection.selectedFolderId
      : folderId
  const [form, setForm] = useState<RecordFormState>(
    () => initial ?? emptyRecordForm(),
  )
  const [unitChosen, setUnitChosen] = useState(false)
  const unit =
    autoUnit && !unitChosen ? (preferredUnits[0] ?? form.unit) : form.unit
  const [formError, setFormError] = useState<string | null>(null)
  const [errors, setErrors] = useState<RecordFormErrors>({})

  /** 直した欄の不備は、その場で消す */
  const change = (patch: Partial<RecordFormState>) => {
    setForm((s) => ({ ...s, ...patch }))
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !(key in patch)),
      ),
    )
  }

  const resolvedFolderId =
    folderPicker != null
      ? folderPicker.folderId
      : isEdit && folderOptions && folderOptions.length > 0
        ? selectedFolderId
        : folderId
  const resolvedFolderLabel =
    folderOptions?.find((f) => f.id === resolvedFolderId)?.label ?? folderName
  const storeFixed = fixedStoreName != null && fixedStoreName.length > 0
  const resolvedSubmitLabel = submitLabel ?? (isEdit ? '保存する' : '追加する')
  const previewPrice = Number(form.price)
  const previewAmount = Number(form.amount)
  const showPreview =
    Number.isFinite(previewPrice) &&
    previewPrice >= 0 &&
    Number.isFinite(previewAmount) &&
    previewAmount > 0

  const previewPerHundred = showPreview
    ? perHundredPrice(previewPrice, previewAmount, unit)
    : null

  const fieldClass = 'w-full rm-field px-3 py-2 text-sm'

  const amountUnitFields = (
    <UnitField
      value={unit}
      onChange={(next) => {
        setUnitChosen(true)
        change({ unit: next })
      }}
      preferredUnits={preferredUnits}
      disabled={busy}
      className={fieldClass}
    >
      {({ select, customInput }) => (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <Field label="内容量" error={errors.amount}>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                className={fieldClass}
                value={form.amount}
                onChange={(e) => change({ amount: e.target.value })}
                required
                disabled={busy}
              />
            </Field>
            <label className="block min-w-0 space-y-1">
              <span className="text-sm text-[var(--rm-text-secondary)]">
                単位
              </span>
              {select}
            </label>
          </div>
          {customInput}
        </>
      )}
    </UnitField>
  )

  const priceField = (
    <Field label="値段（円）" error={errors.price}>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        className={fieldClass}
        value={form.price}
        onChange={(e) => change({ price: e.target.value })}
        required
        disabled={busy}
      />
    </Field>
  )

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formElement = e.currentTarget
    const formForSubmit = storeFixed
      ? { ...form, unit, store_name: fixedStoreName }
      : { ...form, unit }
    const nextErrors = validateRecordForm(formForSubmit)
    if (folderPicker != null && !resolvedFolderId) {
      nextErrors.folder = '品目を選んでください'
    }
    flushSync(() => setErrors(nextErrors))
    if (Object.values(nextErrors).some(Boolean)) {
      focusFirstInvalid(formElement)
      return
    }
    const parsed = parseRecordForm(resolvedFolderId, formForSubmit)
    setFormError(null)
    try {
      await onSubmit(parsed)
    } catch (err) {
      setFormError(toUserMessage(err, '保存に失敗しました。'))
    }
  }

  return (
    <div className="space-y-3" data-edit-surface>
      {isEdit && folderOptions && folderOptions.length > 0 ? (
        <label className="block space-y-1">
          <span className="text-sm text-[var(--rm-text-secondary)]">品目</span>
          <select
            className={fieldClass}
            value={selectedFolderId}
            onChange={(e) =>
              setFolderSelection({
                folderId,
                selectedFolderId: e.target.value,
              })
            }
            disabled={busy}
          >
            {folderOptions.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        !storeFixed &&
        !folderPicker &&
        resolvedFolderLabel && (
          <p className="text-sm text-[var(--rm-text-secondary)]">
            品目{' '}
            <span className="font-bold text-[var(--rm-text-primary)]">
              {resolvedFolderLabel}
            </span>
          </p>
        )
      )}

      {/* ブラウザの吹き出しは候補に重なるので使わず、見出しの横に自分で出す */}
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="購入日" error={errors.recorded_at}>
            <DateInput
              wrapClassName="px-3"
              value={form.recorded_at}
              onChange={(e) => change({ recorded_at: e.target.value })}
              required
              disabled={busy}
            />
          </Field>
          {folderPicker ? (
            <Field label="品目" error={errors.folder}>
              <FolderField
                folders={folderPicker.folders}
                folderId={folderPicker.folderId}
                onFolderChange={(id) => {
                  folderPicker.onFolderChange(id)
                  setErrors((current) => ({ ...current, folder: undefined }))
                }}
                onCreateFolder={folderPicker.onCreateFolder}
                disabled={busy || folderPicker.foldersBusy}
                required
                className={fieldClass}
              />
            </Field>
          ) : !storeFixed ? (
            <Field label="店" error={errors.store_name}>
              <StoreField
                value={form.store_name}
                onChange={(store_name) => change({ store_name })}
                disabled={busy}
                required
                className={fieldClass}
              />
            </Field>
          ) : (
            <div className="hidden sm:block" aria-hidden />
          )}
          {mobilePriceBeforeQuantity ? (
            <>
              <div className="contents sm:hidden">{priceField}</div>
              {amountUnitFields}
              <div className="hidden sm:contents">{priceField}</div>
            </>
          ) : (
            <>
              {amountUnitFields}
              {priceField}
            </>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-sm text-[var(--rm-text-secondary)]">
            補足（任意）
          </span>
          <input
            type="text"
            className={fieldClass}
            value={form.note}
            onChange={(e) => change({ note: e.target.value })}
            disabled={busy}
          />
        </label>

        {showPreview && (
          <p className="rm-amount rounded-md bg-[var(--rm-surface-muted)] px-3 py-2 text-sm text-[var(--rm-text-secondary)]">
            単価{' '}
            <span className="font-bold text-[var(--rm-text-primary)]">
              {previewPerHundred != null
                ? `${formatYen(previewPerHundred, 1)} / 100${unitLabel(unit)}`
                : `${formatYen(unitPrice(previewPrice, previewAmount) ?? 0, 2)} / ${unitLabel(unit)}`}
            </span>
          </p>
        )}

        {formError && <ErrorMessage>{formError}</ErrorMessage>}

        <div className="flex flex-wrap justify-end gap-3 pt-1">
          {onDelete && (
            <Button
              variant="danger"
              onClick={onDelete}
              disabled={busy}
              className="mr-auto"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              削除
            </Button>
          )}
          {onCancel && (
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              キャンセル
            </Button>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? '保存中...' : resolvedSubmitLabel}
          </Button>
        </div>
      </form>
    </div>
  )
}
