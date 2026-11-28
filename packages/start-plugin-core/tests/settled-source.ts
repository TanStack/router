/**
 * Page code: `settled(quiet)`, in a script that has `root`. A hydrating page
 * already looks finished, so each round lets intersection observers run (a
 * visible gate opens), then queued tasks (renders that request code), and only
 * then counts requests in flight. Two rounds alike: nothing is left to happen.
 */
export const settledSource = `const settleRound = () => new Promise((resolve) => {
  const observer = new IntersectionObserver(() => {
    observer.disconnect()
    // a busy browser may give no idle period at all
    requestIdleCallback(resolve, { timeout: 2000 })
  })
  observer.observe(root)
})
const settled = async (quiet = 30, timeout = 10000) => {
  const start = performance.now()
  let last = ''
  let since = performance.now()
  while (performance.now() - start < timeout) {
    await Promise.race([
      settleRound(),
      new Promise((resolve) => setTimeout(resolve, timeout)),
    ])
    const inFlight = window.__harnessInFlight ? await window.__harnessInFlight() : 0
    const state = performance.getEntriesByType('resource').length + ':' + inFlight + ':' + root.innerHTML
    if (state !== last || inFlight > 0) {
      last = state
      since = performance.now()
    } else if (performance.now() - since >= quiet) {
      return
    }
  }
  throw new Error('the page did not settle: ' + root.innerHTML)
}`
