import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { DriveBackupCard } from '../components/DriveBackupCard'
import { Icon } from '../components/Icon'
import { IosGuideCard } from '../components/IosGuideCard'
import { Button, Card, IconButton, PageHeader, Segmented } from '../components/ui'
import {
  backupFileName,
  loadBackupStatus,
  markBackupDone,
  type BackupStatus,
} from '../db/backup'
import { exportDatabase, importDatabase, type DbBootState } from '../db/client'
import {
  deletePaymentMethod,
  listPaymentMethods,
  savePaymentMethod,
  type PaymentMethodRow,
} from '../db/payment-methods'
import type { DbInfo } from '../db/protocol'
import {
  deleteUnit,
  listUnits,
  MAX_UNIT_NAME_LENGTH,
  saveUnit,
  type UnitRow,
} from '../db/units'
import {
  loadPrinterSettings,
  removePin,
  saveFormatSettings,
  savePin,
  savePrinterDevice,
  savePrinterWidth,
  saveProfile,
  verifyStoredPin,
  type PrinterSettings,
  type SetupState,
  type StoreProfile,
} from '../db/settings'
import {
  isBluetoothPrinterSupported,
  pickBluetoothPrinter,
  printWithSavedOrChooser,
  PrinterError,
} from '../lib/bluetooth-printer'
import { buildTestPrintEscPos } from '../lib/escpos'
import { useI18n, type TranslationKey } from '../i18n/context'
import {
  createFormatter,
  MAX_CURRENCY_PREFIX_LENGTH,
  normalizeCurrencyPrefix,
  type NumberFormat,
} from '../lib/format'
import { DRIVE_ENABLED, DRIVE_EVENT } from '../lib/gdrive'
import { detectDevice } from '../lib/platform'
import { formatDateTime } from '../lib/receipt'

type PinMode = 'set' | 'change' | 'remove'
type SettingsTab = 'toko' | 'aplikasi' | 'data'
type PinFieldErrors = { current?: TranslationKey; pin?: TranslationKey; confirm?: TranslationKey }

const SHEET =
  'sheet-enter flex max-h-[92dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg'
const SHEET_BODY =
  'min-h-0 flex-1 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
const SHEET_FOOTER =
  'flex-none border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]'
const INPUT_CLASS =
  'h-[46px] w-full rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'
const DANGER_BUTTON =
  'inline-flex h-[50px] w-full items-center justify-center gap-2 rounded-[16px] border-[1.5px] border-ink bg-danger px-4 text-[14.5px] font-extrabold text-on-primary transition-transform active:scale-[.985] disabled:opacity-45'

function sanitizePin(value: string) {
  return value.replace(/\D/g, '').slice(0, 6)
}

function printerErrorKey(error: unknown): TranslationKey {
  const code = error instanceof PrinterError ? error.code : null
  if (code === 'unsupported') return 'printer.unsupported'
  if (code === 'cancelled') return 'printer.cancelled'
  if (code === 'not_compatible') return 'printer.sppOnly'
  if (code === 'connect_failed') return 'printer.connectFailed'
  if (code === 'write_failed') return 'printer.writeFailed'
  return 'printer.genericError'
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mx-0.5 mt-4 mb-1.5 text-[10px] font-bold tracking-[.07em] text-muted uppercase">
      {children}
    </div>
  )
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[11.5px] font-bold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="mt-1 text-[11px] font-semibold text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 text-[11px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function SheetFrame({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string
  onClose: () => void
  busy?: boolean
  children: ReactNode
}) {
  const { t } = useI18n()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  return (
    <div
      role="presentation"
      onClick={() => {
        if (!busy) onClose()
      }}
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={SHEET}
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="font-display text-[17px] font-extrabold">{title}</h3>
          <span className="flex-1" />
          <IconButton
            icon="x"
            label={t('common.close')}
            size="sm"
            onClick={onClose}
            disabled={busy}
          />
        </div>
        {children}
      </div>
    </div>
  )
}

function ProfileSheet({
  initial,
  onClose,
  onSaved,
}: {
  initial: StoreProfile
  onClose: () => void
  onSaved: (profile: StoreProfile) => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(initial.name)
  const [address, setAddress] = useState(initial.address)
  const [wa, setWa] = useState(initial.wa)
  const [footer, setFooter] = useState(initial.receiptFooter)
  const [nameError, setNameError] = useState(false)
  const [formError, setFormError] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) {
      setNameError(true)
      setFormError(false)
      return
    }
    setSaving(true)
    setFormError(false)
    try {
      const saved = await saveProfile({ name, address, wa, receiptFooter: footer })
      onSaved(saved)
    } catch {
      setSaving(false)
      setFormError(true)
    }
  }

  return (
    <SheetFrame title={t('pengaturan.profileSub')} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className={`${SHEET_BODY} space-y-3.5`}>
          <Field
            id="profile-name"
            label={t('setup.name')}
            error={nameError ? t('setup.nameRequired') : undefined}
          >
            <input
              id="profile-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setNameError(false)
              }}
              className={INPUT_CLASS}
              placeholder={t('setup.namePh')}
              autoComplete="organization"
              aria-invalid={nameError}
              aria-describedby={nameError ? 'profile-name-msg' : undefined}
              autoFocus
            />
          </Field>
          <Field id="profile-address" label={t('setup.address')}>
            <input
              id="profile-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={INPUT_CLASS}
              placeholder={t('setup.addressPh')}
              autoComplete="street-address"
            />
          </Field>
          <Field id="profile-wa" label={t('setup.wa')}>
            <input
              id="profile-wa"
              value={wa}
              onChange={(event) => setWa(event.target.value)}
              className={INPUT_CLASS}
              placeholder={t('setup.waPh')}
              inputMode="tel"
              autoComplete="tel"
            />
          </Field>
          <Field id="profile-footer" label={t('setup.footer')} hint={t('setup.footerHint')}>
            <input
              id="profile-footer"
              value={footer}
              onChange={(event) => setFooter(event.target.value)}
              className={INPUT_CLASS}
              placeholder={t('setup.footerPh')}
            />
          </Field>
          {formError && (
            <p
              role="alert"
              className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
            >
              {t('pengaturan.profileSaveError')}
            </p>
          )}
        </div>
        <div className={SHEET_FOOTER}>
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? t('pengaturan.saving') : t('pengaturan.save')}
          </Button>
        </div>
      </form>
    </SheetFrame>
  )
}

function PaymentMethodSheet({
  method,
  onClose,
  onSaved,
}: {
  method: PaymentMethodRow | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(method?.name ?? '')
  const [error, setError] = useState<'empty' | 'duplicate' | 'save' | null>(null)
  const [saving, setSaving] = useState(false)
  const title = method ? t('pengaturan.editMethodTitle') : t('pengaturan.addMethodTitle')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('empty')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await savePaymentMethod({ id: method?.id, name })
      if (result.ok) {
        onSaved()
        return
      }
      setSaving(false)
      if (result.code === 'empty') setError('empty')
      else if (result.code === 'duplicate') setError('duplicate')
      else setError('save')
    } catch {
      setSaving(false)
      setError('save')
    }
  }

  const message =
    error === 'empty'
      ? t('pengaturan.methodNameRequired')
      : error === 'duplicate'
        ? t('pengaturan.methodDuplicate')
        : error === 'save'
          ? t('pengaturan.methodSaveError')
          : undefined

  return (
    <SheetFrame title={title} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className={`${SHEET_BODY} space-y-3.5`}>
          <Field
            id="method-name"
            label={t('pengaturan.methodName')}
            hint={t('pengaturan.methodHint')}
            error={message}
          >
            <input
              id="method-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              className={INPUT_CLASS}
              placeholder={t('pengaturan.methodNamePh')}
              autoComplete="off"
              maxLength={30}
              aria-invalid={Boolean(error)}
              aria-describedby="method-name-msg"
              autoFocus
            />
          </Field>
        </div>
        <div className={SHEET_FOOTER}>
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? t('pengaturan.saving') : t('pengaturan.save')}
          </Button>
        </div>
      </form>
    </SheetFrame>
  )
}

function UnitSheet({
  unit,
  onClose,
  onSaved,
}: {
  unit: UnitRow | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(unit?.name ?? '')
  const [error, setError] = useState<'empty' | 'duplicate' | 'too_long' | 'save' | null>(null)
  const [saving, setSaving] = useState(false)
  const title = unit ? t('pengaturan.editUnitTitle') : t('pengaturan.addUnitTitle')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('empty')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await saveUnit({ id: unit?.id, name })
      if (result.ok) {
        onSaved()
        return
      }
      setSaving(false)
      if (result.code === 'empty') setError('empty')
      else if (result.code === 'duplicate') setError('duplicate')
      else if (result.code === 'too_long') setError('too_long')
      else setError('save')
    } catch {
      setSaving(false)
      setError('save')
    }
  }

  const message =
    error === 'empty'
      ? t('pengaturan.unitNameRequired')
      : error === 'duplicate'
        ? t('pengaturan.unitDuplicate')
        : error === 'too_long'
          ? t('pengaturan.unitTooLong', { max: MAX_UNIT_NAME_LENGTH })
          : error === 'save'
            ? t('pengaturan.unitSaveError')
            : undefined

  return (
    <SheetFrame title={title} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className={`${SHEET_BODY} space-y-3.5`}>
          <Field
            id="unit-name"
            label={t('pengaturan.unitName')}
            hint={t('pengaturan.unitHint')}
            error={message}
          >
            <input
              id="unit-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              className={INPUT_CLASS}
              placeholder={t('pengaturan.unitNamePh')}
              autoComplete="off"
              maxLength={MAX_UNIT_NAME_LENGTH}
              aria-invalid={Boolean(error)}
              aria-describedby="unit-name-msg"
              autoFocus
            />
          </Field>
        </div>
        <div className={SHEET_FOOTER}>
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? t('pengaturan.saving') : t('pengaturan.save')}
          </Button>
        </div>
      </form>
    </SheetFrame>
  )
}

function PinSheet({
  mode,
  onClose,
  onDone,
}: {
  mode: PinMode
  onClose: () => void
  onDone: (hasPin: boolean) => void
}) {
  const { t } = useI18n()
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<PinFieldErrors>({})
  const [formError, setFormError] = useState<TranslationKey | null>(null)
  const [busy, setBusy] = useState(false)

  const title =
    mode === 'set'
      ? t('pengaturan.setPin')
      : mode === 'change'
        ? t('pengaturan.changePin')
        : t('pengaturan.removePin')
  const submitLabel =
    mode === 'set'
      ? t('pengaturan.setPin')
      : mode === 'change'
        ? t('pengaturan.savePin')
        : t('pengaturan.removePin')

  const clearError = (key: keyof PinFieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next: PinFieldErrors = {}
    if (mode !== 'set' && current.length < 4) next.current = 'setup.pinFormat'
    if (mode !== 'remove') {
      if (pin.length < 4) next.pin = 'setup.pinFormat'
      else if (confirm !== pin) next.confirm = 'setup.pinMismatch'
    }
    setErrors(next)
    setFormError(null)
    if (next.current || next.pin || next.confirm) return

    setBusy(true)
    try {
      if (mode !== 'set') {
        const ok = await verifyStoredPin(current)
        if (!ok) {
          setBusy(false)
          setErrors({ current: 'pengaturan.oldPinWrong' })
          return
        }
      }
      if (mode === 'remove') await removePin()
      else await savePin(pin)
      onDone(mode !== 'remove')
    } catch {
      setBusy(false)
      setFormError('pengaturan.pinError')
    }
  }

  return (
    <SheetFrame title={title} onClose={onClose} busy={busy}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className={`${SHEET_BODY} space-y-3.5`}>
          {mode === 'remove' && (
            <p className="rounded-[12px] border-[1.5px] border-line-soft bg-surface-2 px-3 py-2.5 text-[12px] leading-relaxed text-muted">
              {t('pengaturan.pinRemoveText')}
            </p>
          )}
          {mode !== 'set' && (
            <Field
              id="pin-current"
              label={t('pengaturan.oldPin')}
              error={errors.current && t(errors.current)}
            >
              <input
                id="pin-current"
                type="password"
                value={current}
                onChange={(event) => {
                  setCurrent(sanitizePin(event.target.value))
                  clearError('current')
                }}
                className={`${INPUT_CLASS} tracking-[.28em]`}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                aria-invalid={Boolean(errors.current)}
                aria-describedby={errors.current ? 'pin-current-msg' : undefined}
                autoFocus
              />
            </Field>
          )}
          {mode !== 'remove' && (
            <>
              <Field
                id="pin-new"
                label={mode === 'set' ? t('setup.pin') : t('pengaturan.newPin')}
                error={errors.pin && t(errors.pin)}
              >
                <input
                  id="pin-new"
                  type="password"
                  value={pin}
                  onChange={(event) => {
                    setPin(sanitizePin(event.target.value))
                    clearError('pin')
                    clearError('confirm')
                  }}
                  className={`${INPUT_CLASS} tracking-[.28em]`}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  aria-invalid={Boolean(errors.pin)}
                  aria-describedby={errors.pin ? 'pin-new-msg' : undefined}
                  autoFocus={mode === 'set'}
                />
              </Field>
              <Field
                id="pin-confirm"
                label={t('setup.pinConfirm')}
                error={errors.confirm && t(errors.confirm)}
              >
                <input
                  id="pin-confirm"
                  type="password"
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(sanitizePin(event.target.value))
                    clearError('confirm')
                  }}
                  className={`${INPUT_CLASS} tracking-[.28em]`}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  aria-invalid={Boolean(errors.confirm)}
                  aria-describedby={errors.confirm ? 'pin-confirm-msg' : undefined}
                />
              </Field>
              {mode === 'set' && (
                <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                  <Icon name="lock" className="mt-px size-3.5 flex-none" />
                  {t('setup.pinHint')}
                </p>
              )}
            </>
          )}
          {formError && (
            <p
              role="alert"
              className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
            >
              {t(formError)}
            </p>
          )}
        </div>
        <div className={SHEET_FOOTER}>
          {mode === 'remove' ? (
            <button type="submit" disabled={busy} className={DANGER_BUTTON}>
              <Icon name="trash" className="size-[18px]" />
              {busy ? t('pengaturan.saving') : submitLabel}
            </button>
          ) : (
            <Button type="submit" icon={mode === 'set' ? 'lock' : 'check'} disabled={busy}>
              {busy ? t('pengaturan.saving') : submitLabel}
            </Button>
          )}
        </div>
      </form>
    </SheetFrame>
  )
}

export function PengaturanScreen({
  db,
  setup,
  persisted,
  focusBackup,
  onProfileSaved,
  onPinChanged,
  onLockNow,
  onRestored,
}: {
  db: DbBootState
  setup: SetupState
  persisted: boolean | null
  focusBackup: boolean
  onProfileSaved: (profile: StoreProfile) => void
  onPinChanged: (hasPin: boolean) => void
  onLockNow: () => void
  onRestored: (info: DbInfo) => Promise<void>
}) {
  const { format, lang, locale, setFormatSettings, setLang, t } = useI18n()
  const device = detectDevice()
  const [formatDraft, setFormatDraft] = useState<{
    numberFormat: NumberFormat
    currencyPrefix: string
  } | null>(null)
  const [savingFormat, setSavingFormat] = useState(false)
  const [formatError, setFormatError] = useState(false)
  const [methods, setMethods] = useState<PaymentMethodRow[] | null>(null)
  const [methodsReload, setMethodsReload] = useState(0)
  const [units, setUnits] = useState<UnitRow[] | null>(null)
  const [unitsReload, setUnitsReload] = useState(0)
  const [profileOpen, setProfileOpen] = useState(false)
  const [methodSheet, setMethodSheet] = useState<{ method: PaymentMethodRow | null } | null>(null)
  const [unitSheet, setUnitSheet] = useState<{ unit: UnitRow | null } | null>(null)
  const [pinSheet, setPinSheet] = useState<PinMode | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PaymentMethodRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(false)
  const [unitDeleteTarget, setUnitDeleteTarget] = useState<UnitRow | null>(null)
  const [deletingUnit, setDeletingUnit] = useState(false)
  const [unitDeleteError, setUnitDeleteError] = useState<string | null>(null)
  const [printer, setPrinter] = useState<PrinterSettings | null>(null)
  const [printerReload, setPrinterReload] = useState(0)
  const [printerPickBusy, setPrinterPickBusy] = useState(false)
  const [printerTestBusy, setPrinterTestBusy] = useState(false)
  const [printerError, setPrinterError] = useState<TranslationKey | null>(null)
  const [bluetoothSupported] = useState(() => isBluetoothPrinterSupported())
  const [toast, setToast] = useState<string | null>(null)
  const [sectionTab, setSectionTab] = useState<SettingsTab>('toko')
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null)
  const [backupReload, setBackupReload] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [backupError, setBackupError] = useState<TranslationKey | null>(null)
  const [restoreCandidate, setRestoreCandidate] = useState<{
    name: string
    bytes: ArrayBuffer
  } | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<TranslationKey | null>(null)
  const backupRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    let cancelled = false
    listPaymentMethods().then(
      (rows) => {
        if (!cancelled) setMethods(rows)
      },
      () => {
        if (!cancelled) setMethods((prev) => prev ?? [])
      },
    )
    return () => {
      cancelled = true
    }
  }, [methodsReload])

  useEffect(() => {
    let cancelled = false
    listUnits().then(
      (rows) => {
        if (!cancelled) setUnits(rows)
      },
      () => {
        if (!cancelled) setUnits((prev) => prev ?? [])
      },
    )
    return () => {
      cancelled = true
    }
  }, [unitsReload])

  useEffect(() => {
    let cancelled = false
    loadPrinterSettings().then(
      (settings) => {
        if (!cancelled) setPrinter(settings)
      },
      () => {
        if (!cancelled) {
          setPrinter((prev) => prev ?? { paperWidth: 58, deviceId: null, deviceName: null })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [printerReload])

  useEffect(() => {
    let cancelled = false
    loadBackupStatus().then(
      (status) => {
        if (!cancelled) setBackupStatus(status)
      },
      () => {
        if (!cancelled) {
          setBackupStatus((prev) => prev ?? { lastBackupAt: null, hasSales: false, due: false })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [backupReload])

  useEffect(() => {
    const reload = () => setBackupReload((value) => value + 1)
    window.addEventListener(DRIVE_EVENT, reload)
    return () => window.removeEventListener(DRIVE_EVENT, reload)
  }, [])

  useEffect(() => {
    if (!focusBackup) return
    let scrollTimer = 0
    const tabTimer = window.setTimeout(() => {
      setSectionTab('data')
      scrollTimer = window.setTimeout(
        () => backupRef.current?.scrollIntoView({ block: 'start' }),
        0,
      )
    }, 0)
    return () => {
      window.clearTimeout(tabTimer)
      window.clearTimeout(scrollTimer)
    }
  }, [focusBackup])

  const dbSubtitle =
    db.status === 'ready'
      ? t('pengaturan.dbReady', { version: db.info.sqliteVersion })
      : db.status === 'error'
        ? t('pengaturan.dbError')
        : t('pengaturan.dbLoading')

  const { name, address, wa } = setup.profile
  const initial = name.trim().charAt(0).toUpperCase() || 'T'
  const profileSub = [address, wa].filter(Boolean).join(' · ') || t('pengaturan.profileEmpty')

  const handleProfileSaved = (profile: StoreProfile) => {
    onProfileSaved(profile)
    setProfileOpen(false)
    setToast(t('pengaturan.profileSaved'))
  }

  const handleMethodSaved = () => {
    setMethodSheet(null)
    setMethodsReload((value) => value + 1)
    setToast(t('pengaturan.methodSaved'))
  }

  const handleUnitSaved = () => {
    setUnitSheet(null)
    setUnitsReload((value) => value + 1)
    setToast(t('pengaturan.unitSaved'))
  }

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(false)
    try {
      const ok = await deletePaymentMethod(deleteTarget.id)
      if (!ok) {
        setDeleting(false)
        setDeleteError(true)
        return
      }
      setDeleting(false)
      setDeleteTarget(null)
      setMethodsReload((value) => value + 1)
      setToast(t('pengaturan.methodDeleted'))
    } catch {
      setDeleting(false)
      setDeleteError(true)
    }
  }

  const confirmDeleteUnit = async () => {
    if (!unitDeleteTarget || deletingUnit) return
    setDeletingUnit(true)
    setUnitDeleteError(null)
    try {
      const result = await deleteUnit(unitDeleteTarget.id)
      if (!result.ok) {
        setDeletingUnit(false)
        setUnitDeleteError(
          result.code === 'in_use'
            ? t('pengaturan.unitInUse', { count: result.count ?? 0 })
            : t('pengaturan.unitDeleteError'),
        )
        return
      }
      setDeletingUnit(false)
      setUnitDeleteTarget(null)
      setUnitsReload((value) => value + 1)
      setToast(t('pengaturan.unitDeleted'))
    } catch {
      setDeletingUnit(false)
      setUnitDeleteError(t('pengaturan.unitDeleteError'))
    }
  }

  const handlePrinterWidth = async (value: string) => {
    const paperWidth = value === '80' ? 80 : 58
    setPrinter((prev) => (prev ? { ...prev, paperWidth } : prev))
    setPrinterError(null)
    try {
      await savePrinterWidth(paperWidth)
    } catch {
      setPrinterError('pengaturan.printerSaveError')
      setPrinterReload((value) => value + 1)
    }
  }

  const handleChoosePrinter = async () => {
    if (printerPickBusy || printerTestBusy || !bluetoothSupported) return
    setPrinterPickBusy(true)
    setPrinterError(null)
    try {
      const info = await pickBluetoothPrinter()
      await savePrinterDevice({ id: info.id, name: info.name })
      setPrinter((prev) =>
        prev ? { ...prev, deviceId: info.id, deviceName: info.name } : prev,
      )
      setToast(t('pengaturan.printerSaved'))
    } catch (error) {
      setPrinterError(printerErrorKey(error))
    } finally {
      setPrinterPickBusy(false)
    }
  }

  const handleTestPrint = async () => {
    if (printerTestBusy || printerPickBusy || !bluetoothSupported || !printer) return
    setPrinterTestBusy(true)
    setPrinterError(null)
    try {
      const bytes = buildTestPrintEscPos({
        width: printer.paperWidth,
        title: name.trim() || 'Tukuin',
        lines: [
          t('pengaturan.printerTestHeading'),
          t('pengaturan.printerTestWidth', { width: printer.paperWidth }),
        ],
      })
      const info = await printWithSavedOrChooser(bytes, {
        deviceId: printer.deviceId,
        deviceName: printer.deviceName,
      })
      if (info.id !== printer.deviceId || info.name !== printer.deviceName) {
        await savePrinterDevice({ id: info.id, name: info.name })
        setPrinter((prev) =>
          prev ? { ...prev, deviceId: info.id, deviceName: info.name } : prev,
        )
      }
      setToast(t('pengaturan.printerTestSent'))
    } catch (error) {
      setPrinterError(printerErrorKey(error))
    } finally {
      setPrinterTestBusy(false)
    }
  }

  const handlePinDone = (hasPin: boolean) => {    setPinSheet(null)
    onPinChanged(hasPin)
    setToast(t(hasPin ? 'pengaturan.pinSaved' : 'pengaturan.pinRemoved'))
  }

  const formatValue = formatDraft?.numberFormat ?? format.numberFormat
  const formatPrefix = formatDraft?.currencyPrefix ?? format.currencyPrefix
  const normalizedPrefix = normalizeCurrencyPrefix(formatPrefix)
  const formatDirty =
    formatValue !== format.numberFormat || normalizedPrefix !== format.currencyPrefix
  const formatPreview = createFormatter(lang, {
    numberFormat: formatValue,
    currencyPrefix: normalizedPrefix,
  })

  const handleSaveFormat = async () => {
    if (!formatDirty || savingFormat) return
    setSavingFormat(true)
    setFormatError(false)
    try {
      const saved = await saveFormatSettings({
        numberFormat: formatValue,
        currencyPrefix: normalizedPrefix,
      })
      setFormatSettings(saved)
      setFormatDraft(null)
      setSavingFormat(false)
      setToast(t('pengaturan.formatSaved'))
    } catch {
      setSavingFormat(false)
      setFormatError(true)
    }
  }

  const backupWhen = backupStatus?.lastBackupAt
    ? formatDateTime(backupStatus.lastBackupAt, locale)
    : ''
  const backupTitle =
    backupStatus === null
      ? t('pengaturan.backupLoading')
      : backupWhen
        ? t('pengaturan.backupLast', { when: backupWhen })
        : t('pengaturan.backupNever')
  const backupSub =
    backupStatus === null
      ? null
      : !backupWhen
        ? t('pengaturan.backupNeverHint')
        : backupStatus.due
          ? t('pengaturan.backupDueHint')
          : t('pengaturan.backupOkHint')
  const backupDot =
    backupStatus === null
      ? null
      : backupStatus.due
        ? 'bg-danger'
        : backupWhen
          ? 'bg-[#3E9B5F]'
          : 'bg-accent'

  const handleDownload = async () => {
    if (downloading || restoring) return
    setDownloading(true)
    setBackupError(null)
    try {
      const bytes = await exportDatabase()
      const blob = new Blob([bytes], { type: 'application/x-sqlite3' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFileName()
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      const at = await markBackupDone()
      setBackupStatus((prev) => (prev ? { ...prev, lastBackupAt: at, due: false } : prev))
      setDownloading(false)
      setToast(t('pengaturan.backupSaved'))
    } catch {
      setDownloading(false)
      setBackupError('pengaturan.backupError')
    }
  }

  const handleFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBackupError(null)
    try {
      const bytes = await file.arrayBuffer()
      setRestoreError(null)
      setRestoreCandidate({ name: file.name, bytes })
    } catch {
      setBackupError('pengaturan.restoreFailed')
    }
  }

  const confirmRestore = async () => {
    if (!restoreCandidate || restoring) return
    setRestoring(true)
    setRestoreError(null)
    try {
      const result = await importDatabase(restoreCandidate.bytes)
      if (!result.ok) {
        setRestoring(false)
        setRestoreError(
          result.code === 'invalid_file'
            ? 'pengaturan.restoreInvalid'
            : result.code === 'newer_version'
              ? 'pengaturan.restoreNewer'
              : 'pengaturan.restoreFailed',
        )
        return
      }
      await onRestored(result.info)
      setFormatDraft(null)
      setFormatError(false)
      setRestoring(false)
      setRestoreCandidate(null)
      setMethodsReload((value) => value + 1)
      setUnitsReload((value) => value + 1)
      setPrinterReload((value) => value + 1)
      setBackupReload((value) => value + 1)
      setToast(t('pengaturan.restoreDone'))
    } catch {
      setRestoring(false)
      setRestoreError('pengaturan.restoreFailed')
    }
  }

  return (
    <section className="absolute inset-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <PageHeader title={t('pengaturan.title')} subtitle={t('pengaturan.subtitle')} />

        <div className="mb-2.5 flex">
          <Segmented
            value={sectionTab}
            onChange={setSectionTab}
            ariaLabel={t('pengaturan.tabsLabel')}
            options={[
              { value: 'toko', label: t('pengaturan.tabToko') },
              { value: 'aplikasi', label: t('pengaturan.tabAplikasi') },
              { value: 'data', label: t('pengaturan.tabData') },
            ]}
          />
        </div>

        {sectionTab === 'toko' && (
          <>
        <SectionLabel>{t('pengaturan.profileSub')}</SectionLabel>
        <Card>
          <div className="flex items-center gap-3 p-3.5">
            <span className="grid size-11 flex-none place-items-center rounded-[13px] border-[1.5px] border-ink bg-accent font-display text-lg font-extrabold text-ink shadow-ghost">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[15px] leading-tight font-extrabold">
                {name || t('pengaturan.profileSub')}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted">{profileSub}</div>
            </div>
            <IconButton
              icon="edit"
              label={t('pengaturan.editProfile')}
              size="sm"
              onClick={() => setProfileOpen(true)}
            />
          </div>
        </Card>

        <SectionLabel>{t('pengaturan.payments')}</SectionLabel>
        <Card>
          {methods === null ? (
            <p className="p-3 text-[12px] text-muted">{t('pengaturan.paymentsLoading')}</p>
          ) : (
            <ul>
              {methods.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 border-b border-dashed border-line-soft p-3"
                >
                  <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                    <Icon name="wallet" className="size-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold">{item.name}</div>
                    <div className="mt-px text-[11px] text-muted">
                      {item.is_cash === 1
                        ? t('pengaturan.cashHint')
                        : t('pengaturan.methodCustomHint')}
                    </div>
                  </div>
                  {item.is_cash === 0 && (
                    <div className="flex flex-none items-center gap-1.5">
                      <IconButton
                        icon="edit"
                        label={t('pengaturan.editMethod', { name: item.name })}
                        size="sm"
                        onClick={() => setMethodSheet({ method: item })}
                      />
                      <IconButton
                        icon="trash"
                        label={t('pengaturan.deleteMethod', { name: item.name })}
                        size="sm"
                        onClick={() => {
                          setDeleteError(false)
                          setDeleteTarget(item)
                        }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setMethodSheet({ method: null })}
            className="flex w-full items-center justify-center gap-1.5 rounded-b-[15px] px-3 py-3 text-[12.5px] font-bold text-primary"
          >
            <Icon name="plus" className="size-4" />
            {t('pengaturan.addMethod')}
          </button>
        </Card>
        <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">
          {t('pengaturan.paymentsHint')}
        </p>

        <SectionLabel>{t('pengaturan.units')}</SectionLabel>
        <Card>
          {units === null ? (
            <p className="p-3 text-[12px] text-muted">{t('pengaturan.unitsLoading')}</p>
          ) : (
            <ul>
              {units.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 border-b border-dashed border-line-soft p-3"
                >
                  <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                    <Icon name="box" className="size-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold">{item.name}</div>
                    <div className="mt-px text-[11px] text-muted">
                      {item.is_default === 1
                        ? t('pengaturan.unitDefaultHint')
                        : t('pengaturan.unitCustomHint')}
                    </div>
                  </div>
                  {item.is_default === 0 && (
                    <div className="flex flex-none items-center gap-1.5">
                      <IconButton
                        icon="edit"
                        label={t('pengaturan.editUnit', { name: item.name })}
                        size="sm"
                        onClick={() => setUnitSheet({ unit: item })}
                      />
                      <IconButton
                        icon="trash"
                        label={t('pengaturan.deleteUnit', { name: item.name })}
                        size="sm"
                        onClick={() => {
                          setUnitDeleteError(null)
                          setUnitDeleteTarget(item)
                        }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setUnitSheet({ unit: null })}
            className="flex w-full items-center justify-center gap-1.5 rounded-b-[15px] px-3 py-3 text-[12.5px] font-bold text-primary"
          >
            <Icon name="plus" className="size-4" />
            {t('pengaturan.addUnit')}
          </button>
        </Card>
        <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">
          {t('pengaturan.unitsHint')}
        </p>

        <SectionLabel>{t('pengaturan.printer')}</SectionLabel>
        <Card>
          {printer === null ? (
            <p className="p-3 text-[12px] text-muted">{t('pengaturan.printerLoading')}</p>
          ) : (
            <div className="space-y-3 p-3">
              <div>
                <div className="text-[13px] font-semibold">
                  {t('pengaturan.printerWidth')}
                </div>
                <div className="mt-px text-[11px] leading-snug text-muted">
                  {t('pengaturan.printerWidthHint')}
                </div>
                <div className="mt-2">
                  <Segmented
                    value={String(printer.paperWidth)}
                    onChange={(value) => {
                      void handlePrinterWidth(value)
                    }}
                    ariaLabel={t('pengaturan.printerWidth')}
                    options={[
                      { value: '58', label: t('pengaturan.printer58') },
                      { value: '80', label: t('pengaturan.printer80') },
                    ]}
                  />
                </div>
              </div>

              <div className="border-t border-dashed border-line-soft pt-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                    <Icon name="printer" className="size-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold">
                      {t('pengaturan.printerDevice')}
                    </div>
                    <div className="mt-px truncate text-[11px] text-muted">
                      {printer.deviceName ?? t('pengaturan.printerNone')}
                    </div>
                  </div>
                </div>

                {!bluetoothSupported ? (
                  <p
                    role="alert"
                    className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
                  >
                    {t('printer.unsupported')}
                  </p>
                ) : printerError ? (
                  <p
                    role="alert"
                    className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
                  >
                    {t(printerError)}
                  </p>
                ) : null}

                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <Button
                    variant="ghost"
                    icon="search"
                    disabled={!bluetoothSupported || printerPickBusy || printerTestBusy}
                    onClick={() => {
                      void handleChoosePrinter()
                    }}
                  >
                    {printerPickBusy
                      ? t('pengaturan.printerChooseBusy')
                      : t('pengaturan.printerChoose')}
                  </Button>
                  <Button
                    variant="ghost"
                    icon="printer"
                    disabled={!bluetoothSupported || printerTestBusy || printerPickBusy}
                    onClick={() => {
                      void handleTestPrint()
                    }}
                  >
                    {printerTestBusy
                      ? t('pengaturan.printerTestBusy')
                      : t('pengaturan.printerTest')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
        <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">
          {t('pengaturan.printerHint')}
        </p>
          </>
        )}

        {sectionTab === 'aplikasi' && (
          <>
        <SectionLabel>{t('pengaturan.security')}</SectionLabel>
        <Card>
          <div className="flex items-center gap-2.5 p-3">
            <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
              <Icon name="lock" className="size-[17px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">
                {setup.hasPin ? t('pengaturan.pinActive') : t('pengaturan.pinOff')}
              </div>
              <div className="mt-px text-[11px] text-muted">
                {setup.hasPin ? t('pengaturan.pinActiveHint') : t('pengaturan.pinOffHint')}
              </div>
            </div>
            {setup.hasPin && (
              <span
                aria-hidden="true"
                className="size-[10px] flex-none rounded-full border-[1.5px] border-ink bg-[#3E9B5F]"
              />
            )}
          </div>
          <div className="space-y-2 px-3 pb-3">
            {setup.hasPin ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="ghost" icon="lock" onClick={onLockNow}>
                    {t('pengaturan.lockNow')}
                  </Button>
                  <Button variant="ghost" icon="edit" onClick={() => setPinSheet('change')}>
                    {t('pengaturan.changePin')}
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => setPinSheet('remove')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[12px] py-2 text-[12px] font-bold text-danger"
                >
                  <Icon name="trash" className="size-3.5" />
                  {t('pengaturan.removePin')}
                </button>
              </>
            ) : (
              <Button icon="lock" onClick={() => setPinSheet('set')}>
                {t('pengaturan.setPin')}
              </Button>
            )}
          </div>
        </Card>

        <SectionLabel>{t('pengaturan.language')}</SectionLabel>
        <Card>
          <div className="flex items-center gap-2.5 p-3">
            <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
              <Icon name="globe" className="size-[17px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">{t('pengaturan.language')}</div>
              <div className="mt-px text-[11px] text-muted">{t('pengaturan.langHint')}</div>
            </div>
            <Segmented
              value={lang}
              onChange={setLang}
              ariaLabel={t('pengaturan.language')}
              options={[
                { value: 'id', label: 'ID' },
                { value: 'en', label: 'EN' },
              ]}
            />
          </div>
        </Card>

        <SectionLabel>{t('pengaturan.format')}</SectionLabel>
        <Card>
          <div className="space-y-3 p-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                  <Icon name="wallet" className="size-[17px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold">
                    {t('pengaturan.numberFormat')}
                  </div>
                  <div className="mt-px text-[11px] leading-snug text-muted">
                    {t('pengaturan.numberFormatHint')}
                  </div>
                </div>
              </div>
              <div className="mt-2">
                <Segmented
                  value={formatValue}
                  onChange={(value) => {
                    setFormatDraft({ numberFormat: value, currencyPrefix: formatPrefix })
                    setFormatError(false)
                  }}
                  ariaLabel={t('pengaturan.numberFormat')}
                  options={[
                    { value: 'id', label: '1.234.567,89' },
                    { value: 'intl', label: '1,234,567.89' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="currency-prefix"
                className="mb-1.5 block text-[11.5px] font-bold text-ink"
              >
                {t('pengaturan.currencyPrefix')}
              </label>
              <input
                id="currency-prefix"
                value={formatPrefix}
                onChange={(event) => {
                  setFormatDraft({
                    numberFormat: formatValue,
                    currencyPrefix: event.target.value.slice(0, MAX_CURRENCY_PREFIX_LENGTH),
                  })
                  setFormatError(false)
                }}
                maxLength={MAX_CURRENCY_PREFIX_LENGTH}
                className={INPUT_CLASS}
                placeholder={t('pengaturan.currencyPrefixPh')}
                autoComplete="off"
              />
              <p className="mt-1 text-[11px] leading-snug text-muted">
                {t('pengaturan.currencyPrefixHint')}
              </p>
            </div>

            <div className="num flex items-center justify-between gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface-2 px-3 py-2.5">
              <span className="text-[11px] font-semibold text-muted">
                {t('pengaturan.formatPreview')}
              </span>
              <span className="text-[14px] font-extrabold text-ink">
                {formatPreview.money(123456789)}
              </span>
            </div>

            {formatError && (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {t('pengaturan.formatSaveError')}
              </p>
            )}

            <Button disabled={!formatDirty || savingFormat} onClick={handleSaveFormat}>
              {savingFormat ? t('pengaturan.saving') : t('pengaturan.save')}
            </Button>
          </div>
        </Card>

        {device.ios && (
          <>
            <SectionLabel>{t('ios.section')}</SectionLabel>
            <IosGuideCard standalone={device.standalone} />
          </>
        )}
          </>
        )}

        {sectionTab === 'data' && (
          <>
        <div ref={backupRef} id="backup-section">
          <SectionLabel>{t('pengaturan.backup')}</SectionLabel>
          <Card>
            <div className="flex items-center gap-2.5 p-3">
              <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                <Icon name="download" className="size-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">{backupTitle}</div>
                {backupSub && (
                  <div className="mt-px text-[11px] leading-snug text-muted">{backupSub}</div>
                )}
              </div>
              {backupDot && (
                <span
                  aria-hidden="true"
                  className={`size-[10px] flex-none rounded-full border-[1.5px] border-ink ${backupDot}`}
                />
              )}
            </div>
            <div className="space-y-2 px-3 pb-3">
              <Button
                icon="download"
                onClick={handleDownload}
                disabled={downloading || restoring}
              >
                {downloading ? t('pengaturan.backupDownloading') : t('pengaturan.backupDownload')}
              </Button>
              <Button
                variant="ghost"
                icon="upload"
                onClick={() => fileInputRef.current?.click()}
                disabled={restoring}
              >
                {t('pengaturan.backupRestore')}
              </Button>
              {backupError && (
                <p
                  role="alert"
                  className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
                >
                  {t(backupError)}
                </p>
              )}
            </div>
          </Card>
          <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">
            {t('pengaturan.backupHint')}
          </p>
          <input
            ref={fileInputRef}
            id="backup-file"
            type="file"
            accept=".sqlite,.sqlite3,.db,application/x-sqlite3,application/octet-stream"
            className="hidden"
            onChange={handleFilePicked}
          />
        </div>

        {DRIVE_ENABLED && (
          <>
            <SectionLabel>{t('pengaturan.drive')}</SectionLabel>
            <DriveBackupCard
              disabled={restoring}
              onToast={(message) => setToast(message)}
              onRestoreCandidate={(candidate) => {
                setRestoreError(null)
                setRestoreCandidate(candidate)
              }}
            />
          </>
        )}

        <SectionLabel>{t('pengaturan.database')}</SectionLabel>
        <Card>
          <div className="flex items-center gap-2.5 p-3">
            <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
              <Icon name="database" className="size-[17px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">{t('pengaturan.database')}</div>
              <div
                className={`mt-px text-[11px] ${db.status === 'error' ? 'font-semibold text-danger' : 'text-muted'}`}
                title={db.status === 'error' ? db.message : undefined}
              >
                {dbSubtitle}
              </div>
              {persisted !== null && (
                <div className="mt-0.5 text-[11px] text-muted">
                  {persisted ? t('pengaturan.persistOn') : t('pengaturan.persistOff')}
                </div>
              )}
            </div>
            <span
              aria-hidden="true"
              className={`size-[10px] flex-none rounded-full border-[1.5px] border-ink ${
                db.status === 'ready'
                  ? 'bg-[#3E9B5F]'
                  : db.status === 'error'
                    ? 'bg-danger'
                    : 'bg-accent'
              }`}
            />
          </div>
        </Card>
          </>
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast-enter pointer-events-none absolute bottom-[86px] left-1/2 z-30 max-w-[86%] -translate-x-1/2 rounded-full bg-ink px-3.5 py-2.5 text-center text-[11.5px] leading-snug font-semibold text-bg"
        >
          {toast}
        </div>
      )}

      {profileOpen && (
        <ProfileSheet
          initial={setup.profile}
          onClose={() => setProfileOpen(false)}
          onSaved={handleProfileSaved}
        />
      )}

      {methodSheet && (
        <PaymentMethodSheet
          key={methodSheet.method?.id ?? 'new'}
          method={methodSheet.method}
          onClose={() => setMethodSheet(null)}
          onSaved={handleMethodSaved}
        />
      )}

      {unitSheet && (
        <UnitSheet
          key={unitSheet.unit?.id ?? 'new'}
          unit={unitSheet.unit}
          onClose={() => setUnitSheet(null)}
          onSaved={handleUnitSaved}
        />
      )}

      {pinSheet && (
        <PinSheet key={pinSheet} mode={pinSheet} onClose={() => setPinSheet(null)} onDone={handlePinDone} />
      )}

      {deleteTarget && (
        <div
          role="presentation"
          onClick={() => {
            if (!deleting) setDeleteTarget(null)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,13,8,.45)] px-6"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('pengaturan.deleteMethodTitle', { name: deleteTarget.name })}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[320px] rounded-[18px] border-[1.5px] border-ink bg-bg p-4 shadow-card"
          >
            <h4 className="font-display text-[16px] font-extrabold">
              {t('pengaturan.deleteMethodTitle', { name: deleteTarget.name })}
            </h4>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              {t('pengaturan.deleteMethodText')}
            </p>
            {deleteError && (
              <p
                role="alert"
                className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
              >
                {t('pengaturan.methodDeleteError')}
              </p>
            )}
            <div className="mt-3.5 flex gap-2.5">
              <Button
                variant="ghost"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                {t('common.cancel')}
              </Button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="h-[46px] w-full rounded-[16px] border-[1.5px] border-ink bg-danger px-4 text-[13px] font-bold text-on-primary shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none disabled:opacity-45"
              >
                {deleting ? t('pengaturan.saving') : t('pengaturan.deleteConfirmYes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {unitDeleteTarget && (
        <div
          role="presentation"
          onClick={() => {
            if (!deletingUnit) setUnitDeleteTarget(null)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,13,8,.45)] px-6"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('pengaturan.deleteUnitTitle', { name: unitDeleteTarget.name })}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[320px] rounded-[18px] border-[1.5px] border-ink bg-bg p-4 shadow-card"
          >
            <h4 className="font-display text-[16px] font-extrabold">
              {t('pengaturan.deleteUnitTitle', { name: unitDeleteTarget.name })}
            </h4>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              {t('pengaturan.deleteUnitText')}
            </p>
            {unitDeleteError && (
              <p
                role="alert"
                className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
              >
                {unitDeleteError}
              </p>
            )}
            <div className="mt-3.5 flex gap-2.5">
              <Button
                variant="ghost"
                onClick={() => setUnitDeleteTarget(null)}
                disabled={deletingUnit}
              >
                {t('common.cancel')}
              </Button>
              <button
                type="button"
                onClick={confirmDeleteUnit}
                disabled={deletingUnit}
                className="h-[46px] w-full rounded-[16px] border-[1.5px] border-ink bg-danger px-4 text-[13px] font-bold text-on-primary shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none disabled:opacity-45"
              >
                {deletingUnit ? t('pengaturan.saving') : t('pengaturan.deleteConfirmYes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {restoreCandidate && (        <div
          role="presentation"
          onClick={() => {
            if (!restoring) setRestoreCandidate(null)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,13,8,.45)] px-6"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('pengaturan.restoreConfirmTitle')}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[320px] rounded-[18px] border-[1.5px] border-ink bg-bg p-4 shadow-card"
          >
            <h4 className="font-display text-[16px] font-extrabold">
              {t('pengaturan.restoreConfirmTitle')}
            </h4>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              {t('pengaturan.restoreConfirmText')}
            </p>
            <p className="mt-2 flex items-center gap-1.5 rounded-[10px] border border-line-soft bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-ink">
              <Icon name="database" className="size-3.5 flex-none" />
              <span className="min-w-0 flex-1 truncate">{restoreCandidate.name}</span>
            </p>
            {restoreError && (
              <p
                role="alert"
                className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
              >
                {t(restoreError)}
              </p>
            )}
            <div className="mt-3.5 flex gap-2.5">
              <Button
                variant="ghost"
                onClick={() => setRestoreCandidate(null)}
                disabled={restoring}
              >
                {t('common.cancel')}
              </Button>
              <button
                type="button"
                onClick={confirmRestore}
                disabled={restoring}
                className="h-[46px] w-full rounded-[16px] border-[1.5px] border-ink bg-danger px-4 text-[13px] font-bold text-on-primary shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none disabled:opacity-45"
              >
                {restoring ? t('pengaturan.restoring') : t('pengaturan.restoreConfirmYes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
