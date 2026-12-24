import { useCallback, useEffect, useState } from 'react'
import { DRIVE_ENABLED, DRIVE_EVENT, driveBackupNow, driveDisconnect, driveDownloadBackup, driveListBackups, readDriveMeta, type DriveBackupFile, type DriveErrorCode } from '../lib/gdrive'
import { useI18n, type TranslationKey } from '../i18n/context'
import { formatDateTime } from '../lib/receipt'
import { Icon } from './Icon'
import { Button, Card, IconButton } from './ui'

const SHEET =
  'sheet-enter flex max-h-[82dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg'
const ALERT =
  'rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger'

function messageFor(code: DriveErrorCode, fallback: TranslationKey): TranslationKey | null {
  if (code === 'cancelled') return null
  if (code === 'offline') return 'pengaturan.driveOffline'
  if (code === 'auth') return 'pengaturan.driveAuthError'
  return fallback
}

function sizeKb(size: number) {
  return Math.max(1, Math.round(size / 1024))
}

export function DriveBackupCard({
  disabled,
  onToast,
  onRestoreCandidate,
}: {
  disabled: boolean
  onToast: (message: string) => void
  onRestoreCandidate: (candidate: { name: string; bytes: ArrayBuffer }) => void
}) {
  const { t, locale } = useI18n()
  const [meta, setMeta] = useState(() => readDriveMeta())
  const [backupBusy, setBackupBusy] = useState(false)
  const [error, setError] = useState<DriveErrorCode | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [files, setFiles] = useState<DriveBackupFile[] | null>(null)
  const [sheetError, setSheetError] = useState<DriveErrorCode | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<DriveErrorCode | null>(null)

  const closeSheet = useCallback(() => {
    if (downloadingId) return
    setSheetOpen(false)
    setFiles(null)
    setSheetError(null)
    setDownloadError(null)
  }, [downloadingId])

  useEffect(() => {
    const sync = () => setMeta(readDriveMeta())
    window.addEventListener(DRIVE_EVENT, sync)
    return () => window.removeEventListener(DRIVE_EVENT, sync)
  }, [])

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSheet()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen, closeSheet])

  if (!DRIVE_ENABLED) return null

  const connected = meta !== null && !meta.needsAuth
  const lastAt = meta?.lastBackupAt ? formatDateTime(meta.lastBackupAt, locale) : ''

  const title = connected
    ? t('pengaturan.driveConnected')
    : meta
      ? t('pengaturan.driveNeedsAuth')
      : t('pengaturan.driveNotConnected')
  const subtitle = connected
    ? lastAt
      ? t('pengaturan.driveLastBackup', { when: lastAt })
      : t('pengaturan.driveNoBackup')
    : meta
      ? t('pengaturan.driveNeedsAuthHint')
      : t('pengaturan.driveNotConnectedHint')
  const dot = connected ? 'bg-[#3E9B5F]' : meta ? 'bg-danger' : 'bg-accent'
  const primaryLabel = backupBusy
    ? connected
      ? t('pengaturan.driveBackingUp')
      : t('pengaturan.driveConnecting')
    : connected
      ? t('pengaturan.driveBackupNow')
      : meta
        ? t('pengaturan.driveReconnect')
        : t('pengaturan.driveConnect')
  const cardError = error ? messageFor(error, 'pengaturan.driveError') : null
  const sheetMessage = sheetError ? messageFor(sheetError, 'pengaturan.drivePickError') : null
  const downloadMessage = downloadError
    ? messageFor(downloadError, 'pengaturan.driveDownloadError')
    : null

  const handleBackup = async () => {
    if (backupBusy || disabled) return
    setBackupBusy(true)
    setError(null)
    const outcome = await driveBackupNow('manual')
    setBackupBusy(false)
    if (outcome.ok) {
      onToast(t('pengaturan.driveBackupSaved'))
      return
    }
    setError(outcome.code)
  }

  const handleDisconnect = () => {
    if (backupBusy) return
    driveDisconnect()
    setError(null)
    closeSheet()
    onToast(t('pengaturan.driveDisconnected'))
  }

  const loadFiles = async () => {
    setFiles(null)
    setSheetError(null)
    setDownloadError(null)
    const result = await driveListBackups()
    if (result.ok) {
      setFiles(result.files)
      return
    }
    if (result.code === 'cancelled') {
      setSheetOpen(false)
      return
    }
    setSheetError(result.code)
  }

  const handleOpenRestore = () => {
    if (backupBusy || disabled) return
    setSheetOpen(true)
    void loadFiles()
  }

  const handlePick = async (file: DriveBackupFile) => {
    if (downloadingId || disabled) return
    setDownloadingId(file.id)
    setDownloadError(null)
    const outcome = await driveDownloadBackup(file.id)
    setDownloadingId(null)
    if (!outcome.ok) {
      setDownloadError(outcome.code)
      return
    }
    setSheetOpen(false)
    setFiles(null)
    onRestoreCandidate({ name: file.name, bytes: outcome.bytes })
  }

  return (
    <>
      <Card>
        <div className="flex items-center gap-2.5 p-3">
          <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
            <Icon name="cloud" className="size-[17px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold">{title}</div>
            <div className="mt-px text-[11px] leading-snug text-muted">{subtitle}</div>
          </div>
          <span
            aria-hidden="true"
            className={`size-[10px] flex-none rounded-full border-[1.5px] border-ink ${dot}`}
          />
        </div>
        <div className="space-y-2 px-3 pb-3">
          <Button
            icon={connected ? 'upload' : 'cloud'}
            onClick={handleBackup}
            disabled={backupBusy || disabled}
          >
            {primaryLabel}
          </Button>
          {connected && (
            <Button
              variant="ghost"
              icon="download"
              onClick={handleOpenRestore}
              disabled={backupBusy || disabled}
            >
              {t('pengaturan.driveRestore')}
            </Button>
          )}
          {cardError && (
            <p role="alert" className={ALERT}>
              {t(cardError)}
            </p>
          )}
          {meta && (
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={backupBusy}
              className="flex w-full items-center justify-center gap-1.5 rounded-[12px] py-2 text-[12px] font-bold text-danger disabled:opacity-45"
            >
              <Icon name="x" className="size-3.5" />
              {t('pengaturan.driveDisconnect')}
            </button>
          )}
        </div>
      </Card>
      <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">
        {t('pengaturan.driveHint')}
      </p>

      {sheetOpen && (
        <div
          role="presentation"
          onClick={closeSheet}
          className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('pengaturan.drivePickTitle')}
            onClick={(event) => event.stopPropagation()}
            className={SHEET}
          >
            <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
              <h3 className="font-display text-[17px] font-extrabold">
                {t('pengaturan.drivePickTitle')}
              </h3>
              <span className="flex-1" />
              <IconButton
                icon="x"
                label={t('common.close')}
                size="sm"
                onClick={closeSheet}
                disabled={downloadingId !== null}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {files === null && !sheetError && (
                <p className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted">
                  <Icon name="refresh" className="size-4 animate-spin" />
                  {t('pengaturan.drivePickLoading')}
                </p>
              )}
              {sheetMessage && sheetError && (
                <div className="space-y-2 py-2">
                  <p role="alert" className={ALERT}>
                    {t(sheetMessage)}
                  </p>
                  <Button variant="ghost" icon="refresh" onClick={() => void loadFiles()}>
                    {t('pengaturan.driveRetry')}
                  </Button>
                </div>
              )}
              {files !== null && files.length === 0 && (
                <p className="rounded-[12px] border-[1.5px] border-line-soft bg-surface-2 px-3 py-4 text-center text-[12px] text-muted">
                  {t('pengaturan.drivePickEmpty')}
                </p>
              )}
              {downloadMessage && downloadError && (
                <p role="alert" className={`mb-2 ${ALERT}`}>
                  {t(downloadMessage)}
                </p>
              )}
              {files !== null && files.length > 0 && (
                <ul className="overflow-hidden rounded-[14px] border-[1.5px] border-ink bg-surface">
                  {files.map((file) => (
                    <li
                      key={file.id}
                      className="border-b border-dashed border-line-soft last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => void handlePick(file)}
                        disabled={downloadingId !== null || disabled}
                        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left disabled:opacity-60"
                      >
                        <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
                          <Icon name="cloud" className="size-[17px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold">
                            {file.name}
                          </span>
                          <span className="mt-px block text-[11px] text-muted">
                            {formatDateTime(file.createdAt, locale)} ·{' '}
                            {t('pengaturan.driveFileSize', { size: sizeKb(file.size) })}
                          </span>
                        </span>
                        {downloadingId === file.id ? (
                          <span className="flex-none text-[11px] font-semibold text-muted">
                            {t('pengaturan.driveDownloading')}
                          </span>
                        ) : (
                          <Icon name="download" className="size-4 flex-none text-muted" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
