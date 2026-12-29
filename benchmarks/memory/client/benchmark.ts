import type { RetainedWorkload } from '../retained.ts'

export interface ClientMemoryWorkload extends RetainedWorkload {
  sanity: () => Promise<void> | void
}
