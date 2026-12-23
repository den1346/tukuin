import { useI18n, type TranslationKey } from '../i18n/context'
import { Icon, type IconName } from './Icon'

export type TabId = 'kasir' | 'produk' | 'laporan' | 'pengaturan'

const TABS: { id: TabId; labelKey: TranslationKey; icon: IconName }[] = [
  { id: 'kasir', labelKey: 'nav.kasir', icon: 'cart' },
  { id: 'produk', labelKey: 'nav.produk', icon: 'box' },
  { id: 'laporan', labelKey: 'nav.laporan', icon: 'chart' },
  { id: 'pengaturan', labelKey: 'nav.pengaturan', icon: 'gear' },
]

export function BottomNav({
  active,
  onChange,
}: {
  active: TabId
  onChange: (tab: TabId) => void
}) {
  const { t } = useI18n()
  return (
    <nav
      aria-label={t('nav.label')}
      className="flex flex-none items-stretch gap-0.5 border-t-[1.5px] border-ink bg-surface px-2 pt-1.5 pb-[max(10px,env(safe-area-inset-bottom))]"
    >
      {TABS.map((tab) => {
        const isActive = tab.id === active
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center gap-[3px] rounded-[12px] border-[1.5px] px-0 pt-[7px] pb-[5px] text-[10.5px] font-semibold transition-colors ${
              isActive ? 'border-ink bg-accent text-ink' : 'border-transparent text-muted'
            }`}
          >
            <Icon name={tab.icon} strokeWidth={isActive ? 2.2 : 1.8} className="size-[21px]" />
            <span>{t(tab.labelKey)}</span>
          </button>
        )
      })}
    </nav>
  )
}
