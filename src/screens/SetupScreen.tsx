import { useState, type FormEvent, type ReactNode } from 'react'
import { IosGuideCard } from '../components/IosGuideCard'
import { Button, Card, Segmented } from '../components/ui'
import { saveInitialSetup, type StoreProfile } from '../db/settings'
import { useI18n, type TranslationKey } from '../i18n/context'
import { detectDevice } from '../lib/platform'

type FieldErrors = {
  name?: TranslationKey
}

const INPUT_CLASS =
  'h-[46px] w-full rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'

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

export function SetupScreen({
  onComplete,
}: {
  onComplete: (profile: StoreProfile) => void
}) {
  const { lang, setLang, t } = useI18n()
  const device = detectDevice()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [wa, setWa] = useState('')
  const [footer, setFooter] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState(false)
  const [saving, setSaving] = useState(false)

  const clearError = (key: keyof FieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    if (!name.trim()) nextErrors.name = 'setup.nameRequired'
    setErrors(nextErrors)
    setFormError(false)
    if (nextErrors.name) return

    const profile: StoreProfile = {
      name: name.trim(),
      address: address.trim(),
      wa: wa.replace(/\D/g, ''),
      receiptFooter: footer.trim(),
    }
    setSaving(true)
    try {
      await saveInitialSetup(profile)
      onComplete(profile)
    } catch {
      setSaving(false)
      setFormError(true)
    }
  }

  return (
    <div className="mx-auto flex h-dvh max-w-[430px] flex-col overflow-hidden bg-bg pt-[env(safe-area-inset-top)] md:border-x-[1.5px] md:border-ink">
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <header className="flex items-center gap-2.5 pt-4 pb-2">
            <div className="grid size-[38px] flex-none place-items-center rounded-[12px] border-[1.5px] border-ink bg-primary font-display text-base font-extrabold text-on-primary shadow-card">
              T
            </div>
            <div className="min-w-0 flex-1 font-display text-[15px] font-bold">Tukuin</div>
            <Segmented
              value={lang}
              onChange={setLang}
              ariaLabel={t('pengaturan.language')}
              options={[
                { value: 'id', label: 'ID' },
                { value: 'en', label: 'EN' },
              ]}
            />
          </header>

          <div className="mt-4">
            <h1 className="font-display text-[24px] font-extrabold leading-[1.12]">
              {t('setup.title')}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">{t('setup.subtitle')}</p>
          </div>

          {device.ios && !device.standalone && (
            <div className="mt-4">
              <IosGuideCard standalone={false} />
            </div>
          )}

          <div className="mx-0.5 mt-5 mb-1.5 text-[10px] font-bold uppercase tracking-[.07em] text-muted">
            {t('setup.storeSection')}
          </div>
          <Card className="p-3.5">
            <div className="space-y-3.5">
              <Field id="setup-name" label={t('setup.name')} error={errors.name && t(errors.name)}>
                <input
                  id="setup-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    clearError('name')
                  }}
                  className={INPUT_CLASS}
                  placeholder={t('setup.namePh')}
                  autoComplete="organization"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'setup-name-msg' : undefined}
                  required
                />
              </Field>
              <Field id="setup-address" label={t('setup.address')}>
                <input
                  id="setup-address"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('setup.addressPh')}
                  autoComplete="street-address"
                />
              </Field>
              <Field id="setup-wa" label={t('setup.wa')}>
                <input
                  id="setup-wa"
                  value={wa}
                  onChange={(event) => setWa(event.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('setup.waPh')}
                  inputMode="tel"
                  autoComplete="tel"
                />
              </Field>
              <Field id="setup-footer" label={t('setup.footer')} hint={t('setup.footerHint')}>
                <input
                  id="setup-footer"
                  value={footer}
                  onChange={(event) => setFooter(event.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('setup.footerPh')}
                />
              </Field>
            </div>
          </Card>

          {formError && (
            <p
              role="alert"
              className="mt-3 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
            >
              {t('setup.saveError')}
            </p>
          )}
        </div>

        <div className="flex-none border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? t('setup.saving') : t('setup.submit')}
          </Button>
        </div>
      </form>
    </div>
  )
}
