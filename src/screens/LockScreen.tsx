import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Icon } from '../components/Icon'
import type { StoreProfile } from '../db/settings'
import { useI18n } from '../i18n/context'

const THRESHOLD = 0.9
const THUMB_SIZE = 52
const TRACK_PADDING = 4

export function LockScreen({
  profile,
  onUnlocked,
}: {
  profile: StoreProfile
  onUnlocked: () => void
}) {
  const { t } = useI18n()
  const storeName = profile.name.trim() || 'Tukuin'
  const trackRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startOffset: number } | null>(null)
  const offsetRef = useRef(0)
  const maxOffsetRef = useRef(0)
  const unlockedRef = useRef(false)
  const [offset, setOffset] = useState(0)
  const [maxOffset, setMaxOffset] = useState(0)
  const [dragging, setDragging] = useState(false)

  const measure = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const max = Math.max(0, track.clientWidth - THUMB_SIZE - TRACK_PADDING * 2)
    maxOffsetRef.current = max
    setMaxOffset(max)
    const clamped = Math.min(offsetRef.current, max)
    offsetRef.current = clamped
    setOffset(clamped)
  }, [])

  useEffect(() => {
    measure()
    const track = trackRef.current
    if (!track || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
  }, [measure])

  const setOffsetValue = (value: number) => {
    offsetRef.current = value
    setOffset(value)
  }

  const unlock = () => {
    if (unlockedRef.current) return
    unlockedRef.current = true
    onUnlocked()
  }

  const ratio = maxOffset > 0 ? offset / maxOffset : 0
  const ready = ratio >= THRESHOLD
  const label = ready ? t('lock.slideReady') : t('lock.slide')

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const track = trackRef.current
    if (!track) return
    event.preventDefault()
    track.focus({ preventScroll: true })
    measure()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startOffset: offsetRef.current,
    }
    setDragging(true)
    try {
      track.setPointerCapture(event.pointerId)
    } catch {
      // pointer capture is optional on older browsers
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const max = maxOffsetRef.current
    const next = Math.min(max, Math.max(0, drag.startOffset + (event.clientX - drag.startX)))
    setOffsetValue(next)
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // ignore release failures
    }
    const max = maxOffsetRef.current
    const releasedRatio = max > 0 ? offsetRef.current / max : 0
    if (!cancelled && releasedRatio >= THRESHOLD) {
      setOffsetValue(max)
      unlock()
      return
    }
    setOffsetValue(0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    measure()
    const max = maxOffsetRef.current
    const step = Math.max(1, max * 0.12)
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOffsetValue(Math.min(max, offsetRef.current + step))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      setOffsetValue(Math.max(0, offsetRef.current - step))
    } else if (event.key === 'End') {
      event.preventDefault()
      setOffsetValue(max)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setOffsetValue(0)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setOffsetValue(max)
      unlock()
    }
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

        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={t('lock.slide')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={label}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onKeyDown={handleKeyDown}
          className="relative mt-5 flex h-16 w-full touch-none items-center overflow-hidden rounded-[18px] border-[1.5px] border-ink bg-surface shadow-card select-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-14 text-center text-xs font-bold ${
              ready ? 'text-ink' : 'text-muted'
            }`}
          >
            {label}
          </span>
          <span
            aria-hidden="true"
            style={{ transform: `translateX(${offset}px)` }}
            className={`absolute top-1 left-1 grid size-[52px] place-items-center rounded-[14px] border-[1.5px] border-ink shadow-card ${
              ready ? 'bg-accent text-ink' : 'bg-primary text-on-primary'
            } ${dragging ? '' : 'transition-transform duration-200 ease-out'}`}
          >
            <Icon name={ready ? 'check' : 'chev'} className="size-5" />
          </span>
        </div>

        <p className="mt-4 flex max-w-[290px] items-start gap-1.5 text-[11px] leading-relaxed text-muted">
          <Icon name="info" className="mt-px size-3.5 flex-none" />
          {t('lock.note')}
        </p>
      </div>
    </div>
  )
}
