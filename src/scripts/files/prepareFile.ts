/**
 * Turns a picked file into what is stored: PDFs as they are, photos scaled down so that reports
 * stay light to store, synchronise and put into the PDF (a phone photo of 4 MB becomes ~0.4 MB).
 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const IMAGE_MAX_SIDE = 2048
const JPEG_QUALITY = 0.85
/** Images below this size and within IMAGE_MAX_SIDE are kept untouched. */
const KEEP_IMAGE_BELOW_BYTES = 600 * 1024

/** For <input type="file" accept>. */
export const ATTACHMENT_ACCEPT = 'image/*,application/pdf,.pdf'

export type PrepareErrorCode = 'unsupported' | 'too-large' | 'unreadable'

export class PrepareFileError extends Error {
    constructor(
        readonly code: PrepareErrorCode,
        readonly fileName: string,
    ) {
        super(`${code}: ${fileName}`)
        this.name = 'PrepareFileError'
    }
}

export interface PreparedFile {
    bytes: Uint8Array;
    name: string;
    type: string;
    width?: number;
    height?: number;
}

export function attachmentKind(type: string, name = ''): 'pdf' | 'image' | null {
    if (type === 'application/pdf' || (!type && /\.pdf$/i.test(name))) return 'pdf'
    if (type.startsWith('image/')) return 'image'
    if (!type && /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(name)) return 'image'
    return null
}

/** Image types that every browser shows and that pdfmake can embed. */
export const isEmbeddableImage = (type: string) => type === 'image/jpeg' || type === 'image/png'

export function withExtension(name: string, extension: string): string {
    const base = name.replace(/\.[^./\\]+$/, '') || 'zdjecie'
    return `${base}.${extension}`
}

async function decode(file: Blob): Promise<ImageBitmap | null> {
    if (typeof createImageBitmap !== 'function') return null
    try {
        return await createImageBitmap(file)
    } catch {
        return null // e.g. HEIC outside Safari: stored as it is
    }
}

async function scaleToJpeg(bitmap: ImageBitmap, maxSide: number): Promise<{ blob: Blob; width: number; height: number } | null> {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#ffffff' // transparent PNGs get a white background in JPEG
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    return blob ? { blob, width, height } : null
}

export async function prepareFile(file: File): Promise<PreparedFile> {
    const name = file.name.normalize('NFC') // macOS gives decomposed names ("a" + combining ogonek)
    const kind = attachmentKind(file.type, name)
    if (!kind) throw new PrepareFileError('unsupported', name)
    let bytes: Uint8Array
    try {
        bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
        throw new PrepareFileError('unreadable', name)
    }
    if (kind === 'pdf') {
        if (bytes.byteLength > MAX_FILE_BYTES) throw new PrepareFileError('too-large', name)
        return { bytes, name: name || 'dokument.pdf', type: 'application/pdf' }
    }

    const type = file.type || 'image/jpeg'
    const bitmap = type === 'image/gif' ? null : await decode(file) // GIFs may be animated: keep them
    if (bitmap) {
        try {
            const small = Math.max(bitmap.width, bitmap.height) <= IMAGE_MAX_SIDE && bytes.byteLength <= KEEP_IMAGE_BELOW_BYTES
            if (small && isEmbeddableImage(type)) return { bytes, name, type, width: bitmap.width, height: bitmap.height }
            const scaled = await scaleToJpeg(bitmap, IMAGE_MAX_SIDE)
            if (scaled && (scaled.blob.size < bytes.byteLength || !isEmbeddableImage(type))) {
                return {
                    bytes: new Uint8Array(await scaled.blob.arrayBuffer()),
                    name: withExtension(name, 'jpg'),
                    type: 'image/jpeg',
                    width: scaled.width,
                    height: scaled.height,
                }
            }
            if (bytes.byteLength > MAX_FILE_BYTES) throw new PrepareFileError('too-large', name)
            return { bytes, name, type, width: bitmap.width, height: bitmap.height }
        } finally {
            bitmap.close?.()
        }
    }
    if (bytes.byteLength > MAX_FILE_BYTES) throw new PrepareFileError('too-large', name)
    return { bytes, name: name || 'zdjecie', type }
}
