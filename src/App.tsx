import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from './components/Icon'
import { BottomNav, type TabId } from './components/BottomNav'
import { Button, Card } from './components/ui'
import { requestPersistentStorage } from './db/backup'
import { initDb, type DbBootState } from './db/client'
import type { DbInfo } from './db/protocol'
import { loadSetupState, type SetupState, type StoreProfile } from './db/settings'
import { useI18n } from './i18n/context'
import { tryAutoDriveBackup } from './lib/gdrive'
import { detectDevice } from './lib/platform'
import { usePwaUpdate } from './lib/usePwaUpdate'
import { KasirScreen } from './screens/KasirScreen'
import { LaporanScreen } from './screens/LaporanScreen'
import { LockScreen } from './screens/LockScreen'
import { PengaturanScreen } from './screens/PengaturanScreen'
import { ProdukScreen } from './screens/ProdukScreen'
import { SetupScreen } from './screens/SetupScreen'

type BootState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'setup'; info: DbInfo }
  | { status: 'ready'; info: DbInfo; setup: SetupState }

const TAB_LOCK = 'tukuin-db'

function AppFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex h-dvh max-w-[430px] flex-col overflow-hidden bg-bg pt-[env(safe-area-inset-top)] md:border-x-[1.5px] md:border-ink">
      {children}
    </div>
  )
}

function App() {
  const { formatSettings, setFormatSettings, t } = useI18n()
  const { needRefresh, updating, applyUpdate } = usePwaUpdate()
  const [tab, setTab] = useState<TabId>('kasir')
  const [unlocked, setUnlocked] = useState(false)
  const [boot, setBoot] = useState<BootState>({ status: 'loading' })
  const [device] = useState(() => detectDevice())
  const [tabBlocked, setTabBlocked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [focusBackup, setFocusBackup] = useState(false)
  const [confirmUpdate, setConfirmUpdate] = useState(false)

  useEffect(() => {
    if (!device.supported) return
    let cancelled = false
    let release: (() => void) | null = null

    const requestTabLock = async (): Promise<boolean> => {
      const locks = navigator.locks
      if (!locks) return true
      // A release from a previous attempt (React StrictMode re-run) settles async,
      // so retry briefly before declaring another tab holds the lock.
      for (let tries = 0; tries < 4; tries += 1) {
        const acquired = await new Promise<boolean>((resolve) => {
          locks
            .request(TAB_LOCK, { ifAvailable: true }, (lock) => {
              if (!lock) {
                resolve(false)
                return
              }
              resolve(true)
              return new Promise<void>((done) => {
                release = done
              })
            })
            .catch(() => resolve(true))
        })
        if (acquired) return true
        if (cancelled) return false
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
      return false
    }

    const load = async () => {
      const locked = await requestTabLock()
      if (cancelled) {
        release?.()
        return
      }
      if (!locked) {
        setTabBlocked(true)
        return
      }
      try {
        const info = await initDb()
        const setup = await loadSetupState()
        if (cancelled) return
        setFormatSettings(setup.format)
        setBoot(setup.done ? { status: 'ready', info, setup } : { status: 'setup', info })
      } catch (error) {
        if (!cancelled) {
          setBoot({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }

    void load()
    void requestPersistentStorage().then((ok) => {
      if (!cancelled) setPersisted(ok)
    })

    return () => {
      cancelled = true
      release?.()
    }
  }, [attempt, device.supported, setFormatSettings])

  const autoBackupReady = boot.status === 'ready' && unlocked

  useEffect(() => {
    if (!autoBackupReady) return
    void tryAutoDriveBackup()
  }, [autoBackupReady])

  if (!device.supported) {
    return (
      <AppFrame>
        <div className="grid flex-1 place-items-center px-4">
          <Card className="w-full p-5 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-[14px] border-[1.5px] border-ink bg-primary-soft text-danger">
              <Icon name="globe" className="size-6" />
            </span>
            <h1 className="mt-3 font-display text-base font-extrabold">{t('unsupported.title')}</h1>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {device.missing.includes('https') ? t('unsupported.https') : t('unsupported.text')}
            </p>
            <div className="mt-4">
              <Button icon="refresh" onClick={() => window.location.reload()}>
                {t('unsupported.reload')}
              </Button>
            </div>
          </Card>
        </div>
      </AppFrame>
    )
  }

  if (tabBlocked) {
    const retry = () => {
      setBoot({ status: 'loading' })
      setTabBlocked(false)
      setAttempt((value) => value + 1)
    }
    return (
      <AppFrame>
        <div className="grid flex-1 place-items-center px-4">
          <Card className="w-full p-5 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-[14px] border-[1.5px] border-ink bg-primary-soft text-ink">
              <Icon name="copy" className="size-6" />
            </span>
            <h1 className="mt-3 font-display text-base font-extrabold">{t('tabLock.title')}</h1>
            <p className="mt-1 text-xs leading-relaxed text-muted">{t('tabLock.text')}</p>
            <div className="mt-4">
              <Button icon="refresh" onClick={retry}>
                {t('tabLock.retry')}
              </Button>
            </div>
          </Card>
        </div>
      </AppFrame>
    )
  }

  if (boot.status === 'loading') {
    return (
      <AppFrame>
        <div className="grid flex-1 place-items-center px-6">
          <div className="flex flex-col items-center text-center">
            <div className="grid size-[52px] place-items-center rounded-[16px] border-[1.5px] border-ink bg-primary font-display text-2xl font-extrabold text-on-primary shadow-card">
              T
            </div>
            <div className="mt-3 font-display text-lg font-extrabold">Tukuin</div>
            <p className="mt-1 text-xs text-muted">{t('boot.loading')}</p>
          </div>
        </div>
      </AppFrame>
    )
  }

  if (boot.status === 'error') {
    return (
      <AppFrame>
        <div className="grid flex-1 place-items-center px-4">
          <Card className="w-full p-5 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-[14px] border-[1.5px] border-ink bg-primary-soft text-danger">
              <Icon name="database" className="size-6" />
            </span>
            <h1 className="mt-3 font-display text-base font-extrabold">
              {t('pengaturan.dbError')}
            </h1>
            <p className="mt-1 text-xs break-words text-muted">{boot.message}</p>
          </Card>
        </div>
      </AppFrame>
    )
  }

  if (boot.status === 'setup') {
    const info = boot.info
    return (
      <SetupScreen
        onComplete={(profile) => {
          setUnlocked(true)
          setBoot({
            status: 'ready',
            info,
            setup: { done: true, profile, format: formatSettings },
          })
        }}
      />
    )
  }

  const db: DbBootState = { status: 'ready', info: boot.info }

  if (!unlocked) {
    return <LockScreen profile={boot.setup.profile} onUnlocked={() => setUnlocked(true)} />
  }

  const handleProfileSaved = (profile: StoreProfile) => {
    setBoot((prev) =>
      prev.status === 'ready' ? { ...prev, setup: { ...prev.setup, profile } } : prev,
    )
  }

  const handleRestored = async (info: DbInfo) => {
    const setup = await loadSetupState()
    setFormatSettings(setup.format)
    setUnlocked(false)
    setBoot(setup.done ? { status: 'ready', info, setup } : { status: 'setup', info })
  }

  const openBackup = () => {
    setFocusBackup(true)
    setTab('pengaturan')
  }

  const changeTab = (next: TabId) => {
    setFocusBackup(false)
    setTab(next)
  }

  return (
    <AppFrame>
      <main className="relative min-h-0 flex-1">
        <div className={tab === 'kasir' ? 'absolute inset-0' : 'hidden'}>
          <KasirScreen profile={boot.setup.profile} onOpenBackup={openBackup} active={tab === 'kasir'} />
        </div>
        {tab === 'produk' && <ProdukScreen />}
        {tab === 'laporan' && <LaporanScreen profile={boot.setup.profile} />}
        {tab === 'pengaturan' && (
          <PengaturanScreen
            db={db}
            setup={boot.setup}
            persisted={persisted}
            focusBackup={focusBackup}
            onProfileSaved={handleProfileSaved}
            onLockNow={() => setUnlocked(false)}
            onRestored={handleRestored}
          />
        )}
      </main>
      {needRefresh && (
        <div
          role="status"
          className="mx-4 mb-2 flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-surface px-3 py-2 shadow-ghost"
        >
          <span className="grid size-9 flex-none place-items-center rounded-[11px] border-[1.5px] border-ink bg-accent text-ink">
            <Icon name="refresh" className="size-[18px]" />
          </span>
          <p className="min-w-0 flex-1 text-xs leading-snug font-bold">{t('update.ready')}</p>
          <Button
            variant="pill"
            disabled={updating}
            onClick={() => setConfirmUpdate(true)}
            className="flex-none"
          >
            {updating ? t('update.updating') : t('update.action')}
          </Button>
        </div>
      )}
      {confirmUpdate && (
        <div
          role="presentation"
          onClick={() => {
            if (!updating) setConfirmUpdate(false)
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('update.confirmTitle')}
            onClick={(event) => event.stopPropagation()}
            className="sheet-enter w-full max-w-[430px] rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))]"
          >
            <h3 className="font-display text-[17px] font-extrabold">
              {t('update.confirmTitle')}
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              {t('update.confirmText')}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button
                variant="ghost"
                disabled={updating}
                onClick={() => setConfirmUpdate(false)}
              >
                {t('update.cancel')}
              </Button>
              <Button
                icon="refresh"
                disabled={updating}
                onClick={() => {
                  setConfirmUpdate(false)
                  applyUpdate()
                }}
              >
                {updating ? t('update.updating') : t('update.confirmYes')}
              </Button>
            </div>
          </div>
        </div>
      )}
      <BottomNav active={tab} onChange={changeTab} />
    </AppFrame>
  )
}

export default App
