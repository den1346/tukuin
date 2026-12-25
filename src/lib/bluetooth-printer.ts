const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
]

const PREFERRED_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000fff2-0000-1000-8000-00805f9b34fb',
]

const DEFAULT_CHUNK_SIZE = 100
const DEFAULT_CHUNK_DELAY_MS = 20
const CONNECT_TIMEOUT_MS = 12_000

export type PrinterErrorCode =
  | 'unsupported'
  | 'cancelled'
  | 'connect_failed'
  | 'not_compatible'
  | 'write_failed'

export class PrinterError extends Error {
  code: PrinterErrorCode

  constructor(code: PrinterErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'PrinterError'
    this.code = code
  }
}

export type PrinterDeviceInfo = {
  id: string
  name: string
}

type CharacteristicPropertiesLike = {
  write?: boolean
  writeWithoutResponse?: boolean
}

type WriteData = Uint8Array<ArrayBufferLike>

type CharacteristicLike = {
  uuid: string
  properties?: CharacteristicPropertiesLike
  writeValue?: (value: WriteData) => Promise<void>
  writeValueWithoutResponse?: (value: WriteData) => Promise<void>
  writeValueWithResponse?: (value: WriteData) => Promise<void>
}

type ServiceLike = {
  uuid: string
  getCharacteristics: () => Promise<CharacteristicLike[]>
}

type ServerLike = {
  getPrimaryServices?: () => Promise<ServiceLike[]>
  disconnect?: () => void
}

export type PrinterDeviceLike = {
  id: string
  name?: string | null
  gatt?: {
    connected?: boolean
    connect: () => Promise<ServerLike>
    disconnect?: () => void
  }
}

export type BluetoothLike = {
  requestDevice: (options: {
    acceptAllDevices: boolean
    optionalServices: string[]
  }) => Promise<PrinterDeviceLike>
  getDevices?: () => Promise<PrinterDeviceLike[]>
}

export type SendOptions = {
  chunkSize?: number
  delayMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type PrintOptions = SendOptions & {
  bluetooth?: BluetoothLike | null
}

type Connection = {
  device: PrinterDeviceLike
  characteristic: CharacteristicLike
}

function normalizeUuid(uuid: string) {
  return uuid.toLowerCase()
}

export function getBluetooth(): BluetoothLike | null {
  if (typeof navigator === 'undefined') return null
  const bluetooth = (navigator as unknown as { bluetooth?: BluetoothLike }).bluetooth
  return bluetooth ?? null
}

export function isBluetoothPrinterSupported(): boolean {
  return getBluetooth() !== null
}

function errorCode(error: unknown, fallback: PrinterErrorCode): PrinterErrorCode {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotFoundError') return fallback === 'cancelled' ? 'cancelled' : 'connect_failed'
  if (name === 'NotSupportedError' || name === 'SecurityError') return 'unsupported'
  return fallback
}

function disconnect(device: PrinterDeviceLike) {
  try {
    if (device.gatt?.disconnect) device.gatt.disconnect()
  } catch {
    // ignore disconnect failures
  }
}

function canWrite(characteristic: CharacteristicLike) {
  return Boolean(
    characteristic.properties?.write ||
      characteristic.properties?.writeWithoutResponse ||
      typeof characteristic.writeValue === 'function' ||
      typeof characteristic.writeValueWithoutResponse === 'function' ||
      typeof characteristic.writeValueWithResponse === 'function',
  )
}

async function findWritableCharacteristic(server: ServerLike): Promise<CharacteristicLike | null> {
  let services: ServiceLike[] = []
  try {
    services = (await server.getPrimaryServices?.()) ?? []
  } catch {
    return null
  }
  const ordered = [...services].sort((a, b) => {
    const ai = PRINTER_SERVICES.indexOf(normalizeUuid(a.uuid))
    const bi = PRINTER_SERVICES.indexOf(normalizeUuid(b.uuid))
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
  let fallback: CharacteristicLike | null = null
  for (const service of ordered) {
    let characteristics: CharacteristicLike[] = []
    try {
      characteristics = await service.getCharacteristics()
    } catch {
      continue
    }
    for (const characteristic of characteristics) {
      if (!canWrite(characteristic)) continue
      if (PREFERRED_CHARACTERISTICS.includes(normalizeUuid(characteristic.uuid))) {
        return characteristic
      }
      if (!fallback) fallback = characteristic
    }
  }
  return fallback
}

function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PrinterError('connect_failed')), ms)
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

async function connectDevice(device: PrinterDeviceLike): Promise<Connection> {
  if (!device.gatt) throw new PrinterError('not_compatible')
  let server: ServerLike
  try {
    server = await withTimeout(device.gatt.connect(), CONNECT_TIMEOUT_MS)
  } catch (error) {
    disconnect(device)
    if (error instanceof PrinterError) throw error
    throw new PrinterError(errorCode(error, 'connect_failed'))
  }
  const characteristic = await findWritableCharacteristic(server)
  if (!characteristic) {
    disconnect(device)
    throw new PrinterError('not_compatible')
  }
  return { device, characteristic }
}

async function requestDevice(bluetooth: BluetoothLike): Promise<PrinterDeviceLike> {
  try {
    return await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICES,
    })
  } catch (error) {
    throw new PrinterError(errorCode(error, 'cancelled'))
  }
}

async function writeChunk(characteristic: CharacteristicLike, chunk: Uint8Array) {
  try {
    if (
      characteristic.properties?.writeWithoutResponse &&
      typeof characteristic.writeValueWithoutResponse === 'function'
    ) {
      await characteristic.writeValueWithoutResponse(chunk)
      return
    }
    if (typeof characteristic.writeValue === 'function') {
      await characteristic.writeValue(chunk)
      return
    }
    if (typeof characteristic.writeValueWithResponse === 'function') {
      await characteristic.writeValueWithResponse(chunk)
      return
    }
    if (typeof characteristic.writeValueWithoutResponse === 'function') {
      await characteristic.writeValueWithoutResponse(chunk)
      return
    }
    throw new PrinterError('write_failed')
  } catch (error) {
    if (error instanceof PrinterError) throw error
    throw new PrinterError('write_failed')
  }
}

async function sendBytes(
  characteristic: CharacteristicLike,
  bytes: Uint8Array,
  options?: SendOptions,
) {
  const chunkSize = Math.max(1, Math.floor(options?.chunkSize ?? DEFAULT_CHUNK_SIZE))
  const delayMs = Math.max(0, options?.delayMs ?? DEFAULT_CHUNK_DELAY_MS)
  const sleep =
    options?.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    await writeChunk(characteristic, bytes.slice(offset, offset + chunkSize))
    if (offset + chunkSize < bytes.length) await sleep(delayMs)
  }
}

export async function pickBluetoothPrinter(
  options?: { bluetooth?: BluetoothLike | null },
): Promise<PrinterDeviceInfo> {
  const bluetooth = options?.bluetooth === undefined ? getBluetooth() : options.bluetooth
  if (!bluetooth) throw new PrinterError('unsupported')
  const device = await requestDevice(bluetooth)
  try {
    await connectDevice(device)
    return { id: device.id, name: device.name?.trim() || 'Printer' }
  } finally {
    disconnect(device)
  }
}

export async function printWithSavedOrChooser(
  bytes: Uint8Array,
  saved?: { deviceId?: string | null; deviceName?: string | null },
  options?: PrintOptions,
): Promise<PrinterDeviceInfo> {
  const bluetooth = options?.bluetooth === undefined ? getBluetooth() : options.bluetooth
  if (!bluetooth) throw new PrinterError('unsupported')

  const sendTo = async (
    target: PrinterDeviceLike,
    fallbackName?: string | null,
  ): Promise<PrinterDeviceInfo> => {
    let connection: Connection | null = null
    try {
      connection = await connectDevice(target)
      await sendBytes(connection.characteristic, bytes, options)
      return {
        id: target.id,
        name: target.name?.trim() || fallbackName || 'Printer',
      }
    } finally {
      disconnect(connection?.device ?? target)
    }
  }

  let savedDevice: PrinterDeviceLike | null = null
  if (saved?.deviceId && typeof bluetooth.getDevices === 'function') {
    try {
      const devices = await bluetooth.getDevices()
      savedDevice = devices.find((item) => item.id === saved.deviceId) ?? null
    } catch {
      savedDevice = null
    }
  }
  if (savedDevice) {
    try {
      return await sendTo(savedDevice, saved?.deviceName)
    } catch (error) {
      if (
        !(error instanceof PrinterError) ||
        (error.code !== 'connect_failed' && error.code !== 'not_compatible')
      ) {
        throw error
      }
    }
  }
  const device = await requestDevice(bluetooth)
  return sendTo(device, saved?.deviceName)
}
