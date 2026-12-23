import type { HistoryLocation } from '@tanstack/history'

declare module '@tanstack/history' {
  interface HistoryState {
    /** @internal */
    __tempLocation?: HistoryLocation
    /** @internal */
    __tempKey?: string
    /** @internal */
    __hashScrollIntoViewOptions?: boolean | ScrollIntoViewOptions
  }
}
