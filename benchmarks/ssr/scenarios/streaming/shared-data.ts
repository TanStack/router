export interface SmallPayload {
  label: string
}

export interface BigPayload {
  label: string
  chunks: Array<{
    index: number
    value: string
  }>
}

const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const streamChunkCount = 96
export const streamChunkLength = 192

const chunkTemplates = Array.from({ length: streamChunkCount }, (_, index) =>
  index.toString(36).padEnd(streamChunkLength, alphabet),
)

export function sleep0() {
  // Give SSR a render turn before resolving deferred values. Counted turns
  // avoid grouping concurrent requests by wall-clock timer expiration.
  return new Promise<void>((resolve) => {
    setImmediate(() => setImmediate(resolve))
  })
}

export function makeBigPayload(id: string): BigPayload {
  return {
    label: `slow-big-${id}`,
    chunks: chunkTemplates.map((template, index) => ({
      index,
      value: `${id}:${index}:${template}`,
    })),
  }
}
