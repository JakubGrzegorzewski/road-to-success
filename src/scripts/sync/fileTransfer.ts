import { fromHex, isSha256Hex, toHex } from '@/scripts/files/hash'

/**
 * Copies attachment bytes between devices over a dedicated WebRTC data channel next to the
 * one y-webrtc uses for the document (one channel per connected device).
 *
 * Why not in the Yjs document: y-webrtc sends the whole missing state in one message, and
 * Chrome refuses data channel messages above 256 KB, so a single photo in the document
 * would stop synchronisation altogether. Here files travel in 16 KB chunks, with
 * back-pressure, one request at a time, and are checked against their SHA-256 on arrival.
 *
 * Protocol (text messages are JSON):
 *   hello {v}          both sides, repeated until the other side answers (channel ready)
 *   want  {h}          "send me the file with hash h"
 *   none  {h}          "I don't have it"
 *   file  {h,size,type} start of a file, followed by binary chunks, then
 *   end   {h}
 *   have  {h}          "I have a new file" (the other side may now ask for it)
 *   binary chunk:      32 bytes hash | uint32 LE offset | payload
 */
export const FILE_PROTOCOL_VERSION = 1
export const CHUNK_SIZE = 16 * 1024
const HEADER = 36
const HIGH_WATER = 1024 * 1024
const LOW_WATER = 256 * 1024

/** The subset of RTCDataChannel used here (so tests can pass a fake). */
export interface FileChannel {
    readonly readyState: string;
    readonly bufferedAmount: number;
    bufferedAmountLowThreshold: number;
    binaryType: string;
    send(data: string | ArrayBuffer): void;
    close(): void;
    addEventListener(type: string, listener: (event: { data?: unknown }) => void): void;
    removeEventListener(type: string, listener: (event: { data?: unknown }) => void): void;
}

export interface FileHost {
    /** Hashes needed on this device and not stored yet. */
    missing(): string[];
    has(hash: string): boolean;
    get(hash: string): Promise<{ type: string; data: ArrayBuffer } | undefined>;
    /** Stores a received file; must reject when the bytes don't match the hash. */
    put(hash: string, type: string, bytes: Uint8Array): Promise<void>;
}

export interface TransferOptions {
    maxParallel?: number;
    maxFileBytes?: number;
    idleTimeoutMs?: number;
    helloIntervalMs?: number;
    onProgress?: (hash: string, received: number, size: number) => void;
    onDone?: (hash: string, ok: boolean) => void;
}

type Message =
    | { t: 'hello'; v: number }
    | { t: 'want' | 'none' | 'end' | 'have'; h: string }
    | { t: 'file'; h: string; size: number; type: string }

interface Incoming {
    peer: FilePeer;
    size: number;
    type: string;
    buf: Uint8Array | null;
    received: number;
    timer: ReturnType<typeof setTimeout> | undefined;
}

export class FilePeer {
    ready = false
    closed = false
    private queue: string[] = []
    private sending = false
    private helloTimer: ReturnType<typeof setInterval> | undefined
    private helloCount = 0

    constructor(
        readonly channel: FileChannel,
        private readonly transfer: FileTransfer,
    ) {
        channel.binaryType = 'arraybuffer'
        channel.bufferedAmountLowThreshold = LOW_WATER
        channel.addEventListener('message', this.onMessage)
        channel.addEventListener('close', this.onClose)
        channel.addEventListener('error', this.onClose)
        if (channel.readyState === 'open') this.startHello()
        else channel.addEventListener('open', this.onOpen)
    }

    private onOpen = () => this.startHello()

    private startHello() {
        this.sendJson({ t: 'hello', v: FILE_PROTOCOL_VERSION })
        // the other side may not have created its end of the channel yet: repeat for a while
        this.helloTimer = setInterval(() => {
            if (this.ready || this.closed || ++this.helloCount > 30) return clearInterval(this.helloTimer)
            this.sendJson({ t: 'hello', v: FILE_PROTOCOL_VERSION })
        }, this.transfer.options.helloIntervalMs)
    }

    sendJson(message: Message) {
        if (this.closed || this.channel.readyState !== 'open') return
        try {
            this.channel.send(JSON.stringify(message))
        } catch {
            /* closing */
        }
    }

    private onClose = () => {
        if (this.closed) return
        this.closed = true
        this.ready = false
        clearInterval(this.helloTimer)
        this.channel.removeEventListener('message', this.onMessage)
        this.transfer.peerClosed(this)
    }

    close() {
        this.onClose()
        try {
            this.channel.close()
        } catch {
            /* already closed */
        }
    }

    private onMessage = (event: { data?: unknown }) => {
        const data = event.data
        if (typeof data === 'string') {
            let message: Message
            try {
                message = JSON.parse(data) as Message
            } catch {
                return
            }
            this.handle(message)
        } else if (data instanceof ArrayBuffer) this.transfer.chunk(this, new Uint8Array(data))
        else if (ArrayBuffer.isView(data)) this.transfer.chunk(this, new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    }

    private handle(message: Message) {
        if (message.t === 'hello') {
            if (!this.ready) {
                this.ready = true
                clearInterval(this.helloTimer)
                this.sendJson({ t: 'hello', v: FILE_PROTOCOL_VERSION }) // in case ours was lost
                this.transfer.pump()
            }
            return
        }
        if (!isSha256Hex(message.h)) return
        this.ready = true
        switch (message.t) {
            case 'want':
                if (this.transfer.host.has(message.h)) this.enqueue(message.h)
                else this.sendJson({ t: 'none', h: message.h })
                break
            case 'none':
                this.transfer.notAvailable(this, message.h)
                break
            case 'have':
                this.transfer.availableAt(this, message.h)
                break
            case 'file':
                this.transfer.begin(this, message.h, message.size, message.type)
                break
            case 'end':
                void this.transfer.end(this, message.h)
                break
        }
    }

    private enqueue(hash: string) {
        if (!this.queue.includes(hash)) this.queue.push(hash)
        void this.drain()
    }

    private async drain() {
        if (this.sending) return
        this.sending = true
        try {
            while (!this.closed && this.queue.length > 0) {
                const hash = this.queue.shift()!
                const file = await this.transfer.host.get(hash)
                if (!file) {
                    this.sendJson({ t: 'none', h: hash })
                    continue
                }
                await this.sendFile(hash, file.type, new Uint8Array(file.data))
            }
        } finally {
            this.sending = false
        }
    }

    private async sendFile(hash: string, type: string, bytes: Uint8Array) {
        const key = fromHex(hash)
        this.sendJson({ t: 'file', h: hash, size: bytes.byteLength, type })
        for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
            if (this.closed) return
            await this.waitForBuffer()
            if (this.closed) return
            const part = bytes.subarray(offset, Math.min(offset + CHUNK_SIZE, bytes.byteLength))
            const frame = new Uint8Array(HEADER + part.byteLength)
            frame.set(key, 0)
            new DataView(frame.buffer).setUint32(32, offset, true)
            frame.set(part, HEADER)
            try {
                this.channel.send(frame.buffer)
            } catch {
                return
            }
        }
        this.sendJson({ t: 'end', h: hash })
    }

    private waitForBuffer(): Promise<void> {
        if (this.channel.bufferedAmount <= HIGH_WATER) return Promise.resolve()
        return new Promise<void>((resolve) => {
            const done = () => {
                clearTimeout(timer)
                this.channel.removeEventListener('bufferedamountlow', done)
                resolve()
            }
            const timer = setTimeout(done, 1_000) // re-check even if the event never comes
            this.channel.addEventListener('bufferedamountlow', done)
        }).then(() => (this.closed ? undefined : this.waitForBuffer()))
    }
}

/** One per device: tracks connected peers and what is being downloaded from whom. */
export class FileTransfer {
    readonly peers = new Set<FilePeer>()
    readonly options: Required<Omit<TransferOptions, 'onProgress' | 'onDone'>> & Pick<TransferOptions, 'onProgress' | 'onDone'>
    private incoming = new Map<string, Incoming>()
    /** Peers that said they don't have a file (asked again after they announce it). */
    private tried = new Map<string, Set<FilePeer>>()
    private destroyed = false

    constructor(
        readonly host: FileHost,
        options: TransferOptions = {},
    ) {
        this.options = {
            maxParallel: options.maxParallel ?? 2,
            maxFileBytes: options.maxFileBytes ?? 64 * 1024 * 1024,
            idleTimeoutMs: options.idleTimeoutMs ?? 30_000,
            helloIntervalMs: options.helloIntervalMs ?? 2_000,
            onProgress: options.onProgress,
            onDone: options.onDone,
        }
    }

    addChannel(channel: FileChannel): FilePeer {
        const peer = new FilePeer(channel, this)
        this.peers.add(peer)
        return peer
    }

    /** Ask connected devices for files that are still missing here. */
    pump() {
        if (this.destroyed) return
        for (const hash of this.host.missing()) {
            if (this.incoming.size >= this.options.maxParallel) return
            if (this.incoming.has(hash)) continue
            const tried = this.tried.get(hash)
            const peer = [...this.peers].find((p) => p.ready && !p.closed && !tried?.has(p))
            if (!peer) continue
            this.incoming.set(hash, { peer, size: 0, type: '', buf: null, received: 0, timer: undefined })
            this.touch(hash)
            peer.sendJson({ t: 'want', h: hash })
        }
    }

    /** Tell connected devices that this device now has a file. */
    announce(hash: string) {
        for (const peer of this.peers) if (peer.ready) peer.sendJson({ t: 'have', h: hash })
    }

    /** Bytes received so far for files being downloaded. */
    downloading(): Map<string, { received: number; size: number }> {
        return new Map([...this.incoming].map(([h, i]) => [h, { received: i.received, size: i.size }]))
    }

    destroy() {
        this.destroyed = true
        for (const peer of [...this.peers]) peer.close()
        for (const hash of [...this.incoming.keys()]) this.drop(hash)
        this.tried.clear()
    }

    // ------------------------------------------------------------ called by FilePeer

    peerClosed(peer: FilePeer) {
        this.peers.delete(peer)
        for (const [hash, inc] of [...this.incoming]) if (inc.peer === peer) this.drop(hash)
        for (const set of this.tried.values()) set.delete(peer)
        this.pump()
    }

    notAvailable(peer: FilePeer, hash: string) {
        this.markTried(hash, peer)
        if (this.incoming.get(hash)?.peer === peer) this.drop(hash)
        this.pump()
    }

    availableAt(peer: FilePeer, hash: string) {
        this.tried.get(hash)?.delete(peer)
        this.pump()
    }

    begin(peer: FilePeer, hash: string, size: number, type: string) {
        const inc = this.incoming.get(hash)
        if (!inc || inc.peer !== peer) return
        if (!Number.isInteger(size) || size < 0 || size > this.options.maxFileBytes) {
            this.fail(hash, peer)
            return
        }
        inc.size = size
        inc.type = typeof type === 'string' ? type.slice(0, 100) : ''
        inc.buf = new Uint8Array(size)
        inc.received = 0
        this.touch(hash)
        this.options.onProgress?.(hash, 0, size)
    }

    chunk(peer: FilePeer, frame: Uint8Array) {
        if (frame.byteLength < HEADER) return
        const hash = toHex(frame.subarray(0, 32))
        const inc = this.incoming.get(hash)
        if (!inc || inc.peer !== peer || !inc.buf) return
        const offset = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(32, true)
        const payload = frame.subarray(HEADER)
        if (offset + payload.byteLength > inc.size) {
            this.fail(hash, peer)
            return
        }
        inc.buf.set(payload, offset)
        inc.received += payload.byteLength
        this.touch(hash)
        this.options.onProgress?.(hash, inc.received, inc.size)
    }

    async end(peer: FilePeer, hash: string) {
        const inc = this.incoming.get(hash)
        if (!inc || inc.peer !== peer || !inc.buf) return
        if (inc.received !== inc.size) {
            this.fail(hash, peer)
            return
        }
        clearTimeout(inc.timer)
        inc.timer = undefined
        try {
            await this.host.put(hash, inc.type, inc.buf)
            this.incoming.delete(hash)
            this.tried.delete(hash)
            this.options.onDone?.(hash, true)
            this.pump()
        } catch {
            this.fail(hash, peer)
        }
    }

    // ------------------------------------------------------------ internals

    private touch(hash: string) {
        const inc = this.incoming.get(hash)
        if (!inc) return
        clearTimeout(inc.timer)
        inc.timer = setTimeout(() => this.fail(hash, inc.peer), this.options.idleTimeoutMs)
    }

    private markTried(hash: string, peer: FilePeer) {
        let set = this.tried.get(hash)
        if (!set) this.tried.set(hash, (set = new Set()))
        set.add(peer)
    }

    private fail(hash: string, peer: FilePeer) {
        this.markTried(hash, peer)
        this.drop(hash)
        this.options.onDone?.(hash, false)
        this.pump()
    }

    private drop(hash: string) {
        const inc = this.incoming.get(hash)
        if (inc) clearTimeout(inc.timer)
        this.incoming.delete(hash)
    }
}
