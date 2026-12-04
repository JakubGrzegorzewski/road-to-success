/** SHA-256 of `bytes` as lowercase hex — the key of a file on every device. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
    let digest: Uint8Array
    if (globalThis.crypto?.subtle) {
        digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource))
    } else {
        // plain http in a local network has no crypto.subtle
        const { digest: sha256 } = await import('lib0/hash/sha256')
        digest = sha256(bytes)
    }
    return toHex(digest)
}

export function toHex(bytes: Uint8Array): string {
    let out = ''
    for (const b of bytes) out += b.toString(16).padStart(2, '0')
    return out
}

export function fromHex(hex: string): Uint8Array {
    const out = new Uint8Array(hex.length / 2)
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
    return out
}

export const isSha256Hex = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
