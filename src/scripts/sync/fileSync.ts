import { reactive } from 'vue'
import { getDoc, getMaps } from '@/scripts/store/doc'
import { missingFileHashes } from '@/scripts/files/attachments'
import { fileIndex, getFile, initFileStore, onFileChange, putFile } from '@/scripts/files/fileStore'
import { MAX_FILE_BYTES } from '@/scripts/files/prepareFile'
import { FileTransfer, type FileChannel } from './fileTransfer'

/**
 * Wires {@link FileTransfer} to the WebRTC connections that y-webrtc opens: on each connected
 * peer connection a second, pre-negotiated data channel (same id on both sides, so no extra
 * signalling) carries attachment bytes.
 */
export const FILE_CHANNEL_ID = 1001
export const FILE_CHANNEL_LABEL = 'rts-files'

/** Downloads in progress, by hash (for "receiving… 40 %" placeholders). */
export const fileSyncStatus = reactive({
    downloading: {} as Record<string, { received: number; size: number }>,
})

interface ConnLike {
    connected?: boolean;
    peer?: { _pc?: RTCPeerConnection; once?: (event: string, cb: () => void) => void } | null;
}

let transfer: FileTransfer | null = null
let stopWatching: (() => void) | null = null
const attached = new WeakSet<object>()
let pumpTimer: ReturnType<typeof setTimeout> | undefined

function schedulePump(delay = 300) {
    if (pumpTimer !== undefined) return
    pumpTimer = setTimeout(() => {
        pumpTimer = undefined
        transfer?.pump()
    }, delay)
}

export function startFileSync(): void {
    if (transfer) return
    void initFileStore()
    transfer = new FileTransfer(
        {
            missing: () => (fileIndex.loaded ? missingFileHashes() : []),
            has: (hash) => fileIndex.hashes.has(hash),
            get: (hash) => getFile(hash),
            put: async (hash, type, bytes) => {
                await putFile(bytes, type, hash)
            },
        },
        {
            maxFileBytes: MAX_FILE_BYTES + 1024 * 1024,
            onProgress: (hash, received, size) => {
                fileSyncStatus.downloading[hash] = { received, size }
            },
            onDone: (hash) => {
                delete fileSyncStatus.downloading[hash]
            },
        },
    )
    const { attachments } = getMaps(getDoc())
    const onAttachments = () => schedulePump()
    attachments.observe(onAttachments)
    const offFiles = onFileChange((hash, present) => {
        if (!present) return
        transfer?.announce(hash)
        schedulePump()
    })
    stopWatching = () => {
        attachments.unobserve(onAttachments)
        offFiles()
    }
}

export function stopFileSync(): void {
    stopWatching?.()
    stopWatching = null
    transfer?.destroy()
    transfer = null
    clearTimeout(pumpTimer)
    pumpTimer = undefined
    fileSyncStatus.downloading = {}
}

function open(conn: ConnLike) {
    const pc = conn.peer?._pc
    if (!transfer || !pc || attached.has(conn) || pc.connectionState === 'closed') return
    attached.add(conn)
    try {
        // created after the connection is up, so it reuses the existing SCTP association
        const channel = pc.createDataChannel(FILE_CHANNEL_LABEL, { negotiated: true, id: FILE_CHANNEL_ID, ordered: true })
        transfer.addChannel(channel as unknown as FileChannel)
    } catch (e) {
        console.warn('[files] could not open the file channel', e)
    }
}

/** Adds a file channel to every y-webrtc connection (call on 'peers' events and periodically). */
export function attachConnections(conns: Iterable<ConnLike>): void {
    if (!transfer) return
    for (const conn of conns) {
        if (attached.has(conn)) continue
        if (conn.connected) open(conn)
        else if (conn.peer?.once && !pending.has(conn)) {
            pending.add(conn)
            conn.peer.once('connect', () => open(conn))
        }
    }
}
const pending = new WeakSet<object>()
