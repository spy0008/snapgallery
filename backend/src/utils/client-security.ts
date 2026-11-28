function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function hashText(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', encoded)

  return toHex(new Uint8Array(digest))
}

export function createClientSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))

  const binary = Array.from(bytes)
    .map((byte) => String.fromCharCode(byte))
    .join('')

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '')
}