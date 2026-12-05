import { reactive } from 'vue'
import { isSha256Hex, sha256Hex } from './hash'

/**
 * Bytes of report attachments, kept on this device only (IndexedDB `road-to-success-files`),
 * keyed by SHA-256. The synchronised document holds just the metadata and the hash, so:
 * - the document stays small and syncs quickly, whatever the files weigh;
 * - the same file attached twice is stored once;
 * - a file received from another device can be checked against its key.
 * Files reach other devices through fileTransfer.ts and backups (.rts) carry them too.
 */
export const FILES_DB_NAME = 'road-to-success-files'
const STORE = 'files'
const CHANNEL = 'rts-files'

export interface StoredFile {
    hash: string;
    type: string;
    size: number;
    data: ArrayBuffer;
    storedAt: number;
}

/** Hashes present on this device (reactive, for "not here yet" placeholders). */
export const fileIndex = reactive({
    loaded: false,
    hashes: new Set<string>(),
})

type Listener = (hash: string, present: boolean) => void
const listeners = new Set<Listener>()

/** Called when a file appears on or disappears from this device (also from other tabs). */
export function onFileChange(listener: Listener): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

let dbPromise: Promise<IDBDatabase | null> | null = null
/** Used when IndexedDB is unavailable (private mode in old browsers): files last until reload. */
const memory = new Map<string, StoredFile>()
let channel: BroadcastChannel | null = null

function notify(hash: string, present: boolean, broadcast: boolean) {
    if (present) fileIndex.hashes.add(hash)
    else fileIndex.hashes.delete(hash)
    listeners.forEach((l) => l(hash, present))
    if (broadcast) {
        try {
            channel?.postMessage({ hash, present })
        } catch {
            /* closed */
        }
    }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

function openDb(): Promise<IDBDatabase | null> {
    dbPromise ??= (async () => {
        if (typeof indexedDB === 'undefined') return null
        try {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
                const req = indexedDB.open(FILES_DB_NAME, 1)
                req.onupgradeneeded = () => {
                    if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'hash' })
                }
                req.onsuccess = () => resolve(req.result)
                req.onerror = () => reject(req.error)
                req.onblocked = () => reject(new Error('blocked'))
            })
            db.onversionchange = () => db.close()
            return db
        } catch (e) {
            console.warn('[files] IndexedDB unavailable – attachments are kept in memory only', e)
            return null
        }
    })()
    return dbPromise
}

/** Loads the index of local files and listens to other tabs. Safe to call many times. */
let initPromise: Promise<void> | null = null
export function initFileStore(): Promise<void> {
    initPromise ??= (async () => {
        const db = await openDb()
        const keys = db ? ((await request(db.transaction(STORE).objectStore(STORE).getAllKeys())) as string[]) : [...memory.keys()]
        keys.forEach((k) => fileIndex.hashes.add(k))
        fileIndex.loaded = true
        if (typeof BroadcastChannel !== 'undefined' && !channel) {
            channel = new BroadcastChannel(CHANNEL)
            channel.onmessage = (e: MessageEvent<{ hash?: unknown; present?: unknown }>) => {
                if (isSha256Hex(e.data?.hash)) notify(e.data.hash, e.data.present === true, false)
            }
        }
    })()
    return initPromise
}

export async function hasFile(hash: string): Promise<boolean> {
    await initFileStore()
    return fileIndex.hashes.has(hash)
}

export async function getFile(hash: string): Promise<StoredFile | undefined> {
    await initFileStore()
    const db = await openDb()
    if (!db) return memory.get(hash)
    return (await request(db.transaction(STORE).objectStore(STORE).get(hash))) as StoredFile | undefined
}

export async function getFileBlob(hash: string): Promise<Blob | undefined> {
    const file = await getFile(hash)
    return file && new Blob([file.data], { type: file.type })
}

/**
 * Stores bytes and returns their hash. With `expectedHash` the bytes are checked first
 * (files from other devices and from backups): a mismatch throws and nothing is stored.
 */
export async function putFile(bytes: Uint8Array, type: string, expectedHash?: string): Promise<string> {
    await initFileStore()
    const hash = await sha256Hex(bytes)
    if (expectedHash !== undefined && hash !== expectedHash) throw new Error('file content does not match its hash')
    if (fileIndex.hashes.has(hash)) return hash
    const data = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? (bytes.buffer as ArrayBuffer) : (bytes.slice().buffer as ArrayBuffer)
    const record: StoredFile = { hash, type, size: bytes.byteLength, data, storedAt: Date.now() }
    const db = await openDb()
    if (db) {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(record)
        await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve()
            tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('aborted'))
        })
    } else memory.set(hash, record)
    notify(hash, true, true)
    return hash
}

export async function deleteFile(hash: string): Promise<void> {
    await initFileStore()
    const db = await openDb()
    if (db) {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).delete(hash)
        await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve()
            tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('aborted'))
        })
    } else memory.delete(hash)
    revokeFileUrl(hash)
    notify(hash, false, true)
}

// ---------------------------------------------------------------- object URLs for <img>/<a>

/** Pending or made URLs: simultaneous readers of one file share a single blob: URL. */
const urls = new Map<string, Promise<string | null>>()

/** A blob: URL for a stored file (cached for the session), or null when the file is not here. */
export function fileUrl(hash: string): Promise<string | null> {
    const cached = urls.get(hash)
    if (cached) return cached
    const url = getFileBlob(hash).then((blob) =>
        blob && typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : null)
    urls.set(hash, url)
    // only a URL is kept: a file that is not here (yet), or a failed read, is asked for again next time
    const forget = () => {
        if (urls.get(hash) === url) urls.delete(hash)
    }
    url.then((made) => made ?? forget(), forget)
    return url
}

function revokeFileUrl(hash: string) {
    const url = urls.get(hash)
    urls.delete(hash)
    url?.then((made) => made && URL.revokeObjectURL(made), () => undefined)
}

/** Tests only: forget everything (the IndexedDB database itself is left alone). */
export function __resetFileStore(): void {
    dbPromise?.then((db) => db?.close()).catch(() => undefined)
    dbPromise = null
    initPromise = null
    memory.clear()
    channel?.close()
    channel = null
    fileIndex.loaded = false
    fileIndex.hashes.clear()
    urls.clear()
}
