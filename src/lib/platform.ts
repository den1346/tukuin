export type MissingCapability = 'https' | 'worker' | 'wasm' | 'opfs' | 'locks'

export type DeviceInfo = {
  ios: boolean
  standalone: boolean
  supported: boolean
  missing: MissingCapability[]
}

export function isIosDevice(
  userAgent: string = navigator.userAgent,
  platform: string = navigator.platform,
  maxTouchPoints: number = navigator.maxTouchPoints,
): boolean {
  if (/iPad|iPhone|iPod/.test(userAgent)) return true
  // iPadOS 13+ reports itself as a Mac with touch support.
  return platform === 'MacIntel' && maxTouchPoints > 1
}

export function isAndroidDevice(userAgent: string = navigator.userAgent): boolean {
  return /Android/i.test(userAgent)
}

export function isStandaloneMode(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  if (nav.standalone === true) return true
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  )
}

export function detectDevice(): DeviceInfo {
  const missing: MissingCapability[] = []
  if (!window.isSecureContext) missing.push('https')
  if (typeof Worker !== 'function') missing.push('worker')
  if (typeof WebAssembly !== 'object') missing.push('wasm')
  const storage = navigator.storage as StorageManager | undefined
  if (typeof storage?.getDirectory !== 'function') missing.push('opfs')
  const locks = (navigator as Navigator & { locks?: LockManager }).locks
  if (!locks) missing.push('locks')
  return {
    ios: isIosDevice(),
    standalone: isStandaloneMode(),
    supported: missing.length === 0,
    missing,
  }
}
