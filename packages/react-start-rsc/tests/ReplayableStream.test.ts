import { describe, expect, it } from 'vitest'
import {
  ReplayableStream,
  REPLAYABLE_STREAM_MARKER,
} from '../src/ReplayableStream'

describe('ReplayableStream', () => {
  describe('basic functionality', () => {
    it('should buffer and replay chunks to single consumer', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.enqueue(new Uint8Array([4, 5, 6]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const chunks: Array<Uint8Array> = []
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      expect(chunks).toHaveLength(2)
      expect(chunks[0]).toEqual(new Uint8Array([1, 2, 3]))
      expect(chunks[1]).toEqual(new Uint8Array([4, 5, 6]))
    })

    it('should allow multiple independent consumers', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([10, 20]))
          controller.enqueue(new Uint8Array([30, 40]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)

      const replay1 = replayable.createReplayStream()
      const replay2 = replayable.createReplayStream()

      const reader1 = replay1.getReader()
      const reader2 = replay2.getReader()

      const chunks1: Array<Uint8Array> = []
      const chunks2: Array<Uint8Array> = []

      const r1c1 = await reader1.read()
      const r2c1 = await reader2.read()
      if (!r1c1.done) chunks1.push(r1c1.value)
      if (!r2c1.done) chunks2.push(r2c1.value)

      while (true) {
        const { done, value } = await reader1.read()
        if (done) break
        chunks1.push(value)
      }
      while (true) {
        const { done, value } = await reader2.read()
        if (done) break
        chunks2.push(value)
      }

      expect(chunks1).toHaveLength(2)
      expect(chunks2).toHaveLength(2)
      expect(chunks1[0]).toEqual(new Uint8Array([10, 20]))
      expect(chunks2[0]).toEqual(new Uint8Array([10, 20]))
    })

    it('should support late subscribers (replay from beginning)', async () => {
      let closeController: () => void = () => {}
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
          controller.enqueue(new Uint8Array([2]))
          closeController = () => controller.close()
        },
      })

      const replayable = new ReplayableStream(source)

      const replay1 = replayable.createReplayStream()
      const reader1 = replay1.getReader()
      await reader1.read()

      await new Promise((r) => setTimeout(r, 10))

      closeController()

      const replay2 = replayable.createReplayStream()
      const reader2 = replay2.getReader()

      const chunks: Array<Uint8Array> = []
      while (true) {
        const { done, value } = await reader2.read()
        if (done) break
        chunks.push(value)
      }

      expect(chunks).toHaveLength(2)
      expect(chunks[0]).toEqual(new Uint8Array([1]))
      expect(chunks[1]).toEqual(new Uint8Array([2]))
    })

    it('should have REPLAYABLE_STREAM_MARKER', () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      expect(replayable[REPLAYABLE_STREAM_MARKER]).toBe(true)
    })
  })

  describe('abort handling', () => {
    it('should abort immediately if signal already aborted', async () => {
      const controller = new AbortController()
      controller.abort()

      const source = new ReadableStream<Uint8Array>({
        start(ctrl) {
          ctrl.enqueue(new Uint8Array([1, 2, 3]))
          ctrl.close()
        },
      })

      const replayable = new ReplayableStream(source, {
        signal: controller.signal,
      })
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const { done } = await reader.read()
      expect(done).toBe(true)
    })

    it('should close streams when abort signal fires', async () => {
      const abortController = new AbortController()

      let enqueueFn: (chunk: Uint8Array) => void = () => {}
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          enqueueFn = (chunk) => controller.enqueue(chunk)
        },
      })

      const replayable = new ReplayableStream(source, {
        signal: abortController.signal,
      })
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      enqueueFn(new Uint8Array([1]))

      const { value, done } = await reader.read()
      expect(done).toBe(false)
      expect(value).toEqual(new Uint8Array([1]))

      abortController.abort()

      const result = await reader.read()
      expect(result.done).toBe(true)
    })

    it('should free memory on abort', async () => {
      const abortController = new AbortController()

      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(1000))
          controller.enqueue(new Uint8Array(1000))
        },
      })

      const replayable = new ReplayableStream(source, {
        signal: abortController.signal,
      })

      await new Promise((r) => setTimeout(r, 10))

      abortController.abort()

      const replay = replayable.createReplayStream()
      const reader = replay.getReader()
      const { done } = await reader.read()
      expect(done).toBe(true)
    })
  })

  describe('error handling', () => {
    it('should propagate source stream errors to consumers', async () => {
      let errorController: (err: Error) => void = () => {}

      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
          errorController = (err) => controller.error(err)
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const { value, done } = await reader.read()
      expect(done).toBe(false)
      expect(value).toEqual(new Uint8Array([1]))

      errorController(new Error('Source stream failed'))

      await new Promise((r) => setTimeout(r, 10))

      await expect(reader.read()).rejects.toThrow('Source stream failed')
    })
  })

  describe('async streaming', () => {
    it('should handle slow source streams', async () => {
      const source = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise((r) => setTimeout(r, 10))
          controller.enqueue(new Uint8Array([42]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const { value, done } = await reader.read()
      expect(done).toBe(false)
      expect(value).toEqual(new Uint8Array([42]))

      const { done: finalDone } = await reader.read()
      expect(finalDone).toBe(true)
    })

    it('should allow consumer to read faster than producer', async () => {
      let enqueueCount = 0
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          const interval = setInterval(() => {
            if (enqueueCount < 3) {
              controller.enqueue(new Uint8Array([enqueueCount]))
              enqueueCount++
            } else {
              clearInterval(interval)
              controller.close()
            }
          }, 5)
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const chunks: Array<Uint8Array> = []
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      expect(chunks).toHaveLength(3)
      expect(chunks[0]).toEqual(new Uint8Array([0]))
      expect(chunks[1]).toEqual(new Uint8Array([1]))
      expect(chunks[2]).toEqual(new Uint8Array([2]))
    })
  })

  describe('edge cases', () => {
    it('should handle empty source stream', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const { done } = await reader.read()
      expect(done).toBe(true)
    })

    it('should handle large number of chunks', async () => {
      const numChunks = 100

      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          for (let i = 0; i < numChunks; i++) {
            controller.enqueue(new Uint8Array([i % 256]))
          }
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      const replay = replayable.createReplayStream()
      const reader = replay.getReader()

      const chunks: Array<Uint8Array> = []
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      expect(chunks).toHaveLength(numChunks)
    })

    it('should create multiple replay streams from same source', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)

      const replays = Array.from({ length: 5 }, () =>
        replayable.createReplayStream(),
      )

      for (const replay of replays) {
        const reader = replay.getReader()
        const { value, done } = await reader.read()
        expect(done).toBe(false)
        expect(value).toEqual(new Uint8Array([1, 2, 3]))

        const { done: finalDone } = await reader.read()
        expect(finalDone).toBe(true)
      }
    })
  })

  describe('memory cleanup', () => {
    it('should not auto-release (replays can come at unpredictable times)', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      expect(replayable.isReleased()).toBe(false)

      const replay = replayable.createReplayStream()
      const reader = replay.getReader()
      await reader.read()
      await reader.read()

      await new Promise((r) => setTimeout(r, 10))

      // not auto-released: another replay may come later
      expect(replayable.isReleased()).toBe(false)

      const replay2 = replayable.createReplayStream()
      const reader2 = replay2.getReader()
      const { value } = await reader2.read()
      expect(value).toEqual(new Uint8Array([1, 2, 3]))
    })

    it('should allow explicit release()', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      await new Promise((r) => setTimeout(r, 10))

      expect(replayable.isReleased()).toBe(false)

      replayable.release()

      expect(replayable.isReleased()).toBe(true)
    })

    it('should return empty stream after release()', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      await new Promise((r) => setTimeout(r, 10))

      replayable.release()

      const replay = replayable.createReplayStream()
      const reader = replay.getReader()
      const { done } = await reader.read()
      expect(done).toBe(true)
    })

    it('should cancel upstream when release() is called', async () => {
      let canceledReason: unknown
      let resolveCancel: () => void
      const cancelCalled = new Promise<void>((resolve) => {
        resolveCancel = resolve
      })

      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
        },
        cancel(reason) {
          canceledReason = reason
          resolveCancel()
        },
      })

      const replayable = new ReplayableStream(source)

      const replay = replayable.createReplayStream()
      const replayReader = replay.getReader()
      await replayReader.read()

      replayable.release()
      await cancelCalled

      expect(canceledReason).toBeInstanceOf(Error)
    })

    it('should close active replay stream when release() is called mid-stream', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
          controller.enqueue(new Uint8Array([2]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      await new Promise((r) => setTimeout(r, 10))

      const replay = replayable.createReplayStream()
      const reader = replay.getReader()
      await reader.read()

      replayable.release()

      const { done } = await reader.read()
      expect(done).toBe(true)

      expect(replayable.isReleased()).toBe(true)
    })

    it('should support multiple sequential replays before release', async () => {
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
          controller.close()
        },
      })

      const replayable = new ReplayableStream(source)
      await new Promise((r) => setTimeout(r, 10))

      const replay1 = replayable.createReplayStream()
      const reader1 = replay1.getReader()
      await reader1.read()
      await reader1.read()

      expect(replayable.isReleased()).toBe(false)

      const replay2 = replayable.createReplayStream()
      const reader2 = replay2.getReader()
      const { value } = await reader2.read()
      expect(value).toEqual(new Uint8Array([1]))
      await reader2.read()

      expect(replayable.isReleased()).toBe(false)

      replayable.release()
      expect(replayable.isReleased()).toBe(true)
    })
  })
})
