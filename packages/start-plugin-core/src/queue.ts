/** Runs the tasks `add` gives it, at most `concurrency` at once, once started. */
export class Queue<T> {
  private onSettles: Array<() => void> = []
  private running = false
  private active: Array<() => Promise<unknown>> = []
  private pending: Array<() => Promise<unknown>> = []
  private readonly concurrency: number

  constructor({ concurrency }: { concurrency: number }) {
    this.concurrency = concurrency
  }

  private tick() {
    if (!this.running) {
      return
    }
    while (this.active.length < this.concurrency && this.pending.length) {
      const nextFn = this.pending.shift()!
      this.active.push(nextFn)
      ;(async () => {
        try {
          await nextFn()
        } catch {
          // (`add`'s promise carries the error)
        }
        this.active = this.active.filter((d) => d !== nextFn)
        this.onSettles.forEach((d) => d())
        this.tick()
      })()
    }
  }

  add(fn: () => Promise<T> | T) {
    return new Promise<T>((resolve, reject) => {
      this.pending.push(() =>
        Promise.resolve(fn())
          .then((res) => {
            resolve(res)
            return res
          })
          .catch((err) => {
            reject(err)
            throw err
          }),
      )
      this.tick()
    })
  }

  onSettled(cb: () => void) {
    this.onSettles.push(cb)
    return () => {
      this.onSettles = this.onSettles.filter((d) => d !== cb)
    }
  }

  start() {
    this.running = true
    this.tick()
    return new Promise<void>((resolve) => {
      this.onSettled(() => {
        if (this.isSettled()) {
          resolve()
        }
      })
    })
  }

  isSettled() {
    return !this.active.length && !this.pending.length
  }
}
