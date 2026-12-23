import { useEffect, useRef, useState } from 'react'
import type { ReadInputBarcodeFormat } from 'zxing-wasm/reader'
import { useI18n, type TranslationKey } from '../i18n/context'
import { Icon } from './Icon'
import { Button } from './ui'

export type ScanResult = { close: boolean; notice?: string }

type ScanEngine = { read: (video: HTMLVideoElement) => Promise<string | null> }

type NativeBarcode = { rawValue?: string }
type NativeDetector = { detect: (source: HTMLVideoElement) => Promise<NativeBarcode[]> }
type NativeDetectorCtor = {
  new (options?: { formats?: string[] }): NativeDetector
  getSupportedFormats?: () => Promise<string[]>
}

const NATIVE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
]

const ZXING_FORMATS: ReadInputBarcodeFormat[] = [
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code128',
  'Code39',
  'Code93',
  'ITF',
  'Codabar',
  'QRCode',
  'DataMatrix',
]

const SCAN_INTERVAL_MS = 150
const REPEAT_IGNORE_MS = 2500
const ZXING_MAX_EDGE = 720
const NOTICE_MS = 2200

let zxingPromise: Promise<typeof import('zxing-wasm/reader')> | null = null

function loadZxing() {
  if (!zxingPromise) {
    zxingPromise = Promise.all([
      import('zxing-wasm/reader'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ])
      .then(([zxing, wasm]) => {
        zxing.prepareZXingModule({
          overrides: {
            locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm.default : prefix + path),
          },
        })
        return zxing
      })
      .catch((error: unknown) => {
        zxingPromise = null
        throw error
      })
  }
  return zxingPromise
}

async function createNativeEngine(): Promise<ScanEngine | null> {
  const ctor = (globalThis as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
  if (typeof ctor !== 'function' || typeof ctor.getSupportedFormats !== 'function') return null
  try {
    const supported = await ctor.getSupportedFormats()
    const formats = NATIVE_FORMATS.filter((format) => supported.includes(format))
    if (formats.length === 0) return null
    const detector = new ctor({ formats })
    return {
      read: async (video) => {
        const codes = await detector.detect(video)
        for (const code of codes) {
          const value = code.rawValue?.trim()
          if (value) return value
        }
        return null
      },
    }
  } catch {
    return null
  }
}

async function createZxingEngine(): Promise<ScanEngine> {
  const zxing = await loadZxing()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas 2D unavailable')
  return {
    read: async (video) => {
      const vw = video.videoWidth
      const vh = video.videoHeight
      if (!vw || !vh) return null
      const scale = Math.min(1, ZXING_MAX_EDGE / Math.max(vw, vh))
      const width = Math.max(1, Math.round(vw * scale))
      const height = Math.max(1, Math.round(vh * scale))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.drawImage(video, 0, 0, width, height)
      const results = await zxing.readBarcodes(ctx.getImageData(0, 0, width, height), {
        formats: ZXING_FORMATS,
        maxNumberOfSymbols: 1,
        tryHarder: true,
      })
      for (const result of results) {
        const value = result.isValid ? result.text.trim() : ''
        if (value) return value
      }
      return null
    },
  }
}

function cameraErrorKey(error: unknown): TranslationKey {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'kasir.scanDenied'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'kasir.scanNoCamera'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'kasir.scanBusy'
  }
  return 'kasir.scanError'
}

type Phase = 'starting' | 'scanning' | 'error'

export function BarcodeScanner({
  onScan,
  onClose,
}: {
  onScan: (raw: string) => ScanResult
  onClose: () => void
}) {
  const { t } = useI18n()
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCloseRef = useRef(onClose)
  const onScanRef = useRef(onScan)
  const [phase, setPhase] = useState<Phase>('starting')
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    onCloseRef.current = onClose
    onScanRef.current = onScan
  })

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const videoEl = videoRef.current
    let disposed = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let engine: ScanEngine | null = null
    let engineIsNative = false
    let lastCode = ''
    let lastAt = 0

    const stopStream = () => {
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)

    const fail = (key: TranslationKey) => {
      if (disposed) return
      setPhase('error')
      setErrorKey(key)
      stopStream()
    }

    const loop = async () => {
      if (disposed || !engine) return
      const video = videoEl
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        let raw: string | null = null
        try {
          raw = await engine.read(video)
        } catch {
          if (engineIsNative) {
            try {
              engine = await createZxingEngine()
              engineIsNative = false
            } catch {
              fail('kasir.scanError')
              return
            }
          }
        }
        if (disposed) return
        const code = raw?.trim()
        if (code) {
          const now = Date.now()
          if (!(code === lastCode && now - lastAt < REPEAT_IGNORE_MS)) {
            lastCode = code
            lastAt = now
            const result = onScanRef.current(code)
            if (result.close) {
              onCloseRef.current()
              return
            }
            setNotice(result.notice ?? null)
          }
        }
      }
      if (disposed) return
      timer = setTimeout(loop, SCAN_INTERVAL_MS)
    }

    const start = async () => {
      setPhase('starting')
      setErrorKey(null)
      setNotice(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        fail('kasir.scanInsecure')
        return
      }
      let media: MediaStream
      try {
        media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })
      } catch (error) {
        fail(cameraErrorKey(error))
        return
      }
      if (disposed) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      stream = media
      const video = videoEl
      if (!video) return
      video.muted = true
      video.srcObject = media
      try {
        await video.play()
      } catch {
        // frames may still arrive; the loop waits until videoWidth is available
      }
      if (disposed) return
      try {
        const native = await createNativeEngine()
        if (native) {
          engine = native
          engineIsNative = true
        } else {
          engine = await createZxingEngine()
          engineIsNative = false
        }
      } catch {
        fail('kasir.scanError')
        return
      }
      if (disposed) return
      setPhase('scanning')
      void loop()
    }

    void start()

    return () => {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
      stopStream()
      if (videoEl) videoEl.srcObject = null
      window.removeEventListener('keydown', onKey)
    }
  }, [attempt])

  const message =
    notice ??
    (phase === 'error'
      ? t(errorKey ?? 'kasir.scanError')
      : phase === 'starting'
        ? t('kasir.scanStarting')
        : t('kasir.scanning'))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('kasir.scan')}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-[18px] bg-[rgba(3,6,10,.94)] px-5"
    >
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute top-[max(16px,env(safe-area-inset-top))] right-4 grid size-11 place-items-center rounded-full border border-white/25 text-[#EDF2F7] active:scale-95"
      >
        <Icon name="x" className="size-5" />
      </button>

      <div className="relative size-[240px] overflow-hidden rounded-[22px] border-2 border-white/25 bg-black">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`absolute inset-0 h-full w-full object-cover ${phase === 'error' ? 'hidden' : ''}`}
        />
        {phase === 'error' ? (
          <div className="grid h-full place-items-center text-[#EDF2F7]/70">
            <Icon name="scan" className="size-10" />
          </div>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="scan-move absolute top-[10%] right-[6%] left-[6%] h-0.5 bg-primary shadow-[0_0_14px_var(--color-primary)]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 size-[34px] rounded-tl-[18px] border-t-[3px] border-l-[3px] border-primary"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 bottom-0 size-[34px] rounded-br-[18px] border-r-[3px] border-b-[3px] border-primary"
            />
          </>
        )}
      </div>

      <p
        role="status"
        aria-live="polite"
        className="m-0 max-w-[280px] text-center text-[12.5px] leading-snug text-[#EDF2F7]/85"
      >
        {message}
      </p>

      {phase === 'error' && (
        <div className="w-[180px]">
          <Button onClick={() => setAttempt((n) => n + 1)}>{t('kasir.scanRetry')}</Button>
        </div>
      )}
    </div>
  )
}
