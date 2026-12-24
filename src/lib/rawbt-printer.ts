const RAWBT_PREFIX = 'rawbt:base64,'
const BASE64_CHUNK_SIZE = 0x8000

export function buildRawbtUrl(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_SIZE))
  }
  return `${RAWBT_PREFIX}${btoa(binary)}`
}

export function openRawbtPrint(
  bytes: Uint8Array,
  navigate: (url: string) => void = (url) => {
    window.location.href = url
  },
): void {
  navigate(buildRawbtUrl(bytes))
}
