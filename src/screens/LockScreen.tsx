import { useRef, useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Button } from '../components/ui'
import type { StoreProfile } from '../db/settings'
import { verifyStoredPin } from '../db/settings'
import { useI18n } from '../i18n/context'

const PIN_INPUT =
  'num h-[52px] w-full rounded-[14px] border-[1.5px] border-ink bg-surface px-4 text-center text-[20px] font-bold tracking-[.4em] text-ink placeholder:text-[16px] placeholder:font-normal placeholder:tracking-normal placeholder:text-muted/70'

export function LockScreen({
  profile,
  onUnlocked,
}: {
  profile: StoreProfile
  onUnlocked: () => void
}) {
  const { t } = useI18n()
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const storeName = profile.name.trim() || 'Tukuin'

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (checking || pin.length < 4) return
    setChecking(true)
    setError(null)
    try {
      const ok = await verifyStoredPin(pin)
      if (ok) {
        onUnlocked()
        return
      }
      setError(t('lock.wrong'))
    } catch {
      setError(t('lock.wrong'))
    }
    setChecking(false)
    setPin('')
    inputRef.current?.focus()
  }

  return (
    <div className="mx-auto flex h-dvh max-w-[430px] flex-col overflow-hidden bg-bg pt-[env(safe-area-inset-top)] md:border-x-[1.5px] md:border-ink">
      <div className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="grid size-[52px] place-items-center rounded-[16px] border-[1.5px] border-ink bg-primary font-display text-2xl font-extrabold text-on-primary shadow-card">
          T
        </div>
        <div className="mt-3 font-display text-lg font-extrabold">{storeName}</div>

        <div className="mt-7 grid size-[54px] place-items-center rounded-full border-[1.5px] border-ink bg-accent text-ink shadow-card">
          <Icon name="lock" className="size-6" />
        </div>
        <h1 className="mt-3 font-display text-[20px] font-extrabold">{t('lock.title')}</h1>
        <p className="mt-1 max-w-[250px] text-center text-xs leading-relaxed text-muted">
          {t('lock.subtitle')}
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-5 w-full">
          <label htmlFor="lock-pin" className="sr-only">
            {t('lock.pinLabel')}
          </label>
          <input
            ref={inputRef}
            id="lock-pin"
            type="password"
            value={pin}
            onChange={(event) => {
              setPin(event.target.value.replace(/\D/g, '').slice(0, 6))
              setError(null)
            }}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            placeholder={t('lock.pinLabel')}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'lock-pin-msg' : undefined}
            autoFocus
            className={PIN_INPUT}
          />
          {error && (
            <p
              id="lock-pin-msg"
              role="alert"
              className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-center text-xs font-semibold text-danger"
            >
              {error}
            </p>
          )}
          <div className="mt-4">
            <Button type="submit" icon="lock" disabled={checking || pin.length < 4}>
              {checking ? t('lock.checking') : t('lock.unlock')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
