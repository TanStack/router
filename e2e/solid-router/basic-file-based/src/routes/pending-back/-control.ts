export type PendingBackControl = {
  data: Promise<string>
  resolve: (value: string) => void
  started: Promise<void>
  markStarted: () => void
}

declare global {
  interface Window {
    pendingBackControl?: PendingBackControl
  }
}
