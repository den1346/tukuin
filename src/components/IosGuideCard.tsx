import type { TranslationKey } from '../i18n/context'
import { useI18n } from '../i18n/context'
import { Icon } from './Icon'
import { Card } from './ui'

const STEPS: TranslationKey[] = ['ios.installStep1', 'ios.installStep2', 'ios.installStep3']

export function IosGuideCard({ standalone }: { standalone: boolean }) {
  const { t } = useI18n()

  if (standalone) {
    return (
      <>
        <Card>
          <div className="flex items-center gap-2.5 p-3">
            <span className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
              <Icon name="check" className="size-[17px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">{t('ios.installedTitle')}</div>
              <div className="mt-px text-[11px] leading-snug text-muted">{t('ios.installedSub')}</div>
            </div>
          </div>
        </Card>
        <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">{t('ios.storageWarn')}</p>
      </>
    )
  }

  return (
    <>
      <Card>
        <div className="flex items-center gap-2.5 p-3">
          <span className="grid size-[34px] flex-none place-items-center rounded-[10px] border-[1.5px] border-ink bg-accent text-ink">
            <Icon name="share" className="size-[17px]" />
          </span>
          <div className="min-w-0 flex-1 text-[13px] font-semibold">{t('ios.installTitle')}</div>
        </div>
        <ol className="space-y-1.5 px-3 pb-3">
          {STEPS.map((key, index) => (
            <li key={key} className="flex items-start gap-2 text-xs leading-snug">
              <span className="mt-px grid size-[18px] flex-none place-items-center rounded-full border-[1.5px] border-ink bg-surface-2 text-[10px] font-bold">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">{t(key)}</span>
            </li>
          ))}
        </ol>
      </Card>
      <p className="mx-0.5 mt-1.5 text-[11px] leading-relaxed text-muted">{t('ios.installWhy')}</p>
      <p className="mx-0.5 mt-1 text-[11px] leading-relaxed text-muted">{t('ios.storageWarn')}</p>
    </>
  )
}
