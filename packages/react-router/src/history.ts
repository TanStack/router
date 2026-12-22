import type { HistoryLocation } from '@tanstack/history'

declare module '@tanstack/history' {
  interface HistoryState {
    __tempLocation?: Pick<HistoryLocation, 'href' | 'state'>
    __tempKey?: string
    __hashScrollIntoViewOptions?: boolean | ScrollIntoViewOptions
  }
}
