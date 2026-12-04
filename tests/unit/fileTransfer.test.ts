import { describe, expect, it } from 'vitest'
import { CHUNK_SIZE, FileTransfer, type FileChannel, type FileHost } from '@/scripts/sync/fileTransfer'
import { sha256Hex } from '@/scripts/files/hash'

type Listener = (event: { data?: unknown }) => void

/** In-memory stand-in for a pair of RTCDataChannels (messages delivered asynchronously). */
class FakeChannel implements FileChannel {
    readyState = 'open'
    bufferedAmount = 0
    bufferedAmountLowThreshold = 0
    binaryType = 'blob'
    other!: FakeChannel
    sent = 0
    private listeners = new Map<string, Set<Listener>>()
    /** Drop everything (the other side has not opened its end yet). */
    deaf = false

    static pair(): [FakeChannel, FakeChannel] {
        const a = new FakeChannel()
        const b = new FakeChannel()
        a.other = b
        b.other = a
        return [a, b]
    }

    send(data: string | ArrayBuffer) {
        if (this.readyState !== 'open') throw new Error('closed')
        this.sent++
        const copy = typeof data === 'string' ? data : data.slice(0)
        setTimeout(() => {
            if (!this.other.deaf && this.other.readyState === 'open') this.other.emit('message', { data: copy })
        }, 0)
    }

    close() {
        if (this.readyState === 'closed') return
        this.readyState = 'closed'
        this.emit('close', {})
        this.other.readyState = 'closed'
        this.other.emit('close', {})
    }

    addEventListener(type: string, listener: Listener) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set())
        this.listeners.get(type)!.add(listener)
    }

    removeEventListener(type: string, listener: Listener) {
        this.listeners.get(type)?.delete(listener)
    }

    emit(type: string, event: { data?: unknown }) {
        for (const l of [...(this.listeners.get(type) ?? [])]) l(event)
    }
}

class MemoryHost implements FileHost {
    files = new Map<string, { type: string; data: ArrayBuffer }>()
    needed = new Set<string>()
    async add(data: Uint8Array, type = 'image/jpeg') {
        const hash = await sha256Hex(data)
        this.files.set(hash, { type, data: data.slice().buffer })
        return hash
    }
    missing() {
        return [...this.needed].filter((h) => !this.files.has(h))
    }
    has(hash: string) {
        return this.files.has(hash)
    }
    async get(hash: string) {
        return this.files.get(hash)
    }
    async put(hash: string, type: string, bytes: Uint8Array) {
        if ((await sha256Hex(bytes)) !== hash) throw new Error('hash mismatch')
        this.files.set(hash, { type, data: bytes.slice().buffer })
    }
}

const until = async (check: () => boolean, ms = 2000) => {
    const start = Date.now()
    while (!check()) {
        if (Date.now() - start > ms) throw new Error('timeout')
        await new Promise((r) => setTimeout(r, 5))
    }
}

function connect(a: FileTransfer, b: FileTransfer) {
    const [ca, cb] = FakeChannel.pair()
    a.addChannel(ca)
    b.addChannel(cb)
    return [ca, cb] as const
}

describe('file transfer between devices', () => {
    it('copies a missing file in chunks and checks it', async () => {
        const phone = new MemoryHost()
        const laptop = new MemoryHost()
        const photo = new Uint8Array(5 * CHUNK_SIZE + 123).map((_, i) => (i * 7) % 256)
        const hash = await phone.add(photo)
        laptop.needed.add(hash)
        const progress: number[] = []
        const a = new FileTransfer(phone, { helloIntervalMs: 20 })
        const b = new FileTransfer(laptop, { helloIntervalMs: 20, onProgress: (_h, received) => progress.push(received) })
        connect(a, b)

        await until(() => laptop.has(hash))
        expect(new Uint8Array(laptop.files.get(hash)!.data)).toEqual(photo)
        expect(laptop.files.get(hash)!.type).toBe('image/jpeg')
        expect(progress.at(-1)).toBe(photo.byteLength)
        expect(progress.length).toBeGreaterThan(5)
        a.destroy()
        b.destroy()
    })

    it('finds a peer that has the file, and asks again when a peer announces a new file', async () => {
        const mentor = new MemoryHost()
        const empty = new MemoryHost()
        const mentee = new MemoryHost()
        const data = new TextEncoder().encode('%PDF konspekt')
        const hash = await sha256Hex(data)
        mentor.needed.add(hash)
        const m = new FileTransfer(mentor, { helloIntervalMs: 20 })
        const e = new FileTransfer(empty, { helloIntervalMs: 20 })
        const s = new FileTransfer(mentee, { helloIntervalMs: 20 })
        connect(m, e)
        connect(m, s)
        await new Promise((r) => setTimeout(r, 60))
        expect(mentor.has(hash)).toBe(false) // nobody has it yet

        await mentee.add(data, 'application/pdf')
        s.announce(hash)
        await until(() => mentor.has(hash))
        expect(mentor.files.get(hash)!.type).toBe('application/pdf')
        ;[m, e, s].forEach((t) => t.destroy())
    })

    it('becomes ready even when the first hello is lost, and stops on close', async () => {
        const a = new MemoryHost()
        const b = new MemoryHost()
        const hash = await a.add(new Uint8Array([1, 2, 3]))
        b.needed.add(hash)
        const ta = new FileTransfer(a, { helloIntervalMs: 20 })
        const tb = new FileTransfer(b, { helloIntervalMs: 20 })
        const [ca, cb] = FakeChannel.pair()
        cb.deaf = true // b has not created its end yet
        ta.addChannel(ca)
        await new Promise((r) => setTimeout(r, 10))
        cb.deaf = false
        tb.addChannel(cb)
        await until(() => b.has(hash))

        ca.close()
        expect(ta.peers.size).toBe(0)
        expect(tb.peers.size).toBe(0)
        ta.destroy()
        tb.destroy()
    })

    it('does not store a file whose bytes do not match the hash', async () => {
        const liar = new MemoryHost()
        const victim = new MemoryHost()
        const real = new TextEncoder().encode('prawdziwe zdjęcie')
        const hash = await sha256Hex(real)
        liar.files.set(hash, { type: 'image/jpeg', data: new TextEncoder().encode('podróbka').buffer })
        victim.needed.add(hash)
        let failed = 0
        const tl = new FileTransfer(liar, { helloIntervalMs: 20 })
        const tv = new FileTransfer(victim, { helloIntervalMs: 20, onDone: (_h, ok) => (failed += ok ? 0 : 1) })
        connect(tl, tv)
        await until(() => failed > 0)
        expect(victim.has(hash)).toBe(false)
        tl.destroy()
        tv.destroy()
    })
})
