import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-[16px] border-[1.5px] border-ink bg-surface shadow-card ${className}`}>
      {children}
    </div>
  )
}

type ButtonVariant = 'primary' | 'ghost' | 'pill'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  icon?: IconName
}

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    'h-[50px] w-full rounded-[16px] bg-primary px-4 text-[14.5px] font-extrabold text-on-primary active:scale-[.985] disabled:opacity-45',
  ghost:
    'h-[46px] w-full rounded-[16px] border-[1.5px] border-ink bg-surface px-4 text-[13px] font-bold text-ink shadow-ghost active:translate-x-px active:translate-y-px active:shadow-none',
  pill: 'h-[34px] rounded-full border-[1.5px] border-ink bg-primary px-3 text-xs font-bold text-on-primary shadow-card active:translate-x-0.5 active:translate-y-0.5 active:shadow-none',
}

const BUTTON_ICON_SIZE: Record<ButtonVariant, string> = {
  primary: 'size-[18px]',
  ghost: 'size-[17px]',
  pill: 'size-3.5',
}

export function Button({
  variant = 'primary',
  icon,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap transition-[transform,box-shadow] ${BUTTON_STYLES[variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} className={BUTTON_ICON_SIZE[variant]} />}
      {children}
    </button>
  )
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName
  label: string
  size?: 'md' | 'sm'
}

export function IconButton({
  icon,
  label,
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  const box = size === 'sm' ? 'size-8 rounded-[10px]' : 'size-[38px] rounded-[12px]'
  const iconSize = size === 'sm' ? 'size-[15px]' : 'size-[18px]'
  return (
    <button
      type={type}
      aria-label={label}
      className={`grid flex-none place-items-center border-[1.5px] border-ink bg-surface text-ink shadow-card transition-transform active:scale-95 ${box} ${className}`}
      {...rest}
    >
      <Icon name={icon} className={iconSize} />
    </button>
  )
}

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean
}

export function Chip({ active = false, className = '', type = 'button', ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`flex-none whitespace-nowrap rounded-full border-[1.5px] border-ink px-3.5 py-2 text-xs font-semibold transition-colors ${
        active ? 'bg-ink text-on-primary' : 'bg-surface text-ink'
      } ${className}`}
      {...rest}
    />
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  ariaLabel?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-none rounded-full border-[1.5px] border-ink bg-surface-2 p-[3px]"
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
              on ? 'bg-ink text-on-primary' : 'text-muted'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="flex items-end justify-between gap-2.5 pt-[18px] pb-3">
      <div>
        <h1 className="font-display text-[21px] font-extrabold leading-[1.15]">{title}</h1>
        {subtitle && <p className="mt-[3px] text-[11.5px] text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: IconName
  title: string
  text: string
}) {
  return (
    <Card className="flex flex-col items-center px-5 py-8 text-center">
      <span className="grid size-12 place-items-center rounded-[14px] border-[1.5px] border-ink bg-icon-bg text-ink">
        <Icon name={icon} className="size-6" />
      </span>
      <h2 className="mt-3 font-display text-base font-extrabold">{title}</h2>
      <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-muted">{text}</p>
    </Card>
  )
}
