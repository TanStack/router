/**
 * A real Chromium page (Playwright) running the dev server's own HMR client.
 * One browser per process; pages are bounded (unbounded pages made Chromium
 * fail with `ERR_INSUFFICIENT_RESOURCES`): `runInPage` uses a per-file pool
 * of `runPageLimit` pages, `openPage` at most `openPageLimit` open at once.
 */
import { SettleTimeout } from './run-node'
import type {
  Browser,
  BrowserContext,
  ConsoleMessage,
  Page,
  WebSocket,
} from '@playwright/test'

export interface BrowserPage {
  /** The Playwright page. */
  page: Page
  /** How many times the page loaded (a full reload counts). */
  loads: () => number
  /** Uncaught errors of the page and what it logged with `console.error`. */
  errors: Array<string>
  console: Array<string>
  /** Text content of the first element matching `selector` (default `body`). */
  text: (selector?: string) => Promise<string>
  /** Waits until the element's text holds or matches `expected` (Playwright's locator wait, default 15 s). */
  waitForText: (
    expected: string | RegExp,
    options?: { selector?: string; timeout?: number },
  ) => Promise<void>
  /** Closes the page and its browser context. */
  close: () => Promise<void>
}

/** Pages `runInPage` runs on in one test process, at most. */
const runPageLimit = 4
/** Pages `openPage` keeps open in one test process at once, at most. */
const openPageLimit = 16

/**
 * The Chromium executable to launch, when Playwright's own build cannot run
 * on the platform (Alpine Linux: Playwright ships no musl build; the CI job
 * installs the distribution's Chromium and names it here).
 */
const chromiumExecutable = process.env.TANSTACK_COMPILER_TESTS_CHROMIUM

let browser: Promise<Browser> | undefined

/**
 * The process's browser (the `browser` fixture's too), launched on first
 * use; a failed launch is retried on the next use.
 */
export function launch(): Promise<Browser> {
  if (!browser) {
    const launching = import('@playwright/test').then(({ chromium }) =>
      chromium.launch({
        headless: true,
        ...(chromiumExecutable ? { executablePath: chromiumExecutable } : {}),
      }),
    )
    browser = launching
    launching.catch(() => {
      if (browser === launching) {
        browser = undefined
      }
    })
  }
  return browser
}

/** Closes the process's browser, if one was launched (a later use launches another). */
export async function closeBrowser(): Promise<void> {
  const launched = browser
  browser = undefined
  await (await launched?.catch(() => undefined))?.close()
}

/** The page's requests in flight, from now on. */
export function trackRequests(browser: Pick<BrowserPage, 'page'>) {
  const inFlight = new Set<unknown>()
  browser.page.on('request', (request) => inFlight.add(request))
  browser.page.on('requestfinished', (request) => inFlight.delete(request))
  browser.page.on('requestfailed', (request) => inFlight.delete(request))
  // A new document (a reload) ends the old one's requests
  browser.page.on('framenavigated', (frame) => {
    if (frame === browser.page.mainFrame()) {
      inFlight.clear()
    }
  })
  return () => inFlight.size
}

/** A counting semaphore (first come, first served). */
function semaphore(limit: number) {
  let held = 0
  const waiting: Array<() => void> = []
  return async (): Promise<() => void> => {
    if (held >= limit) {
      await new Promise<void>((resolve) => waiting.push(resolve))
    } else {
      held++
    }
    let released = false
    return () => {
      if (released) {
        return
      }
      released = true
      const next = waiting.shift()
      if (next) {
        next()
      } else {
        held--
      }
    }
  }
}

/** The 404 of the browser's own `/favicon.ico` request (full Chromium only): not the page's error. */
export function faviconMiss(message: ConsoleMessage) {
  try {
    return new URL(message.location().url).pathname === '/favicon.ico'
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// The run pages: a pool per test file, reused by the file's runs

/** The context of the run pages: one HTTP cache for the file's runs. */
let runContext: Promise<BrowserContext> | undefined
/** Run pages no run holds, ready for the next one (each on `about:blank`). */
const idlePages: Array<Page> = []
const runSlot = semaphore(runPageLimit)
const openSlot = semaphore(openPageLimit)

async function takeRunPage(): Promise<Page> {
  const idle = idlePages.pop()
  if (idle && !idle.isClosed()) {
    return idle
  }
  if (!runContext) {
    const context = launch().then((opened) => opened.newContext())
    runContext = context
    // (a context that failed to open is opened again by the next run)
    context.catch(() => {
      if (runContext === context) {
        runContext = undefined
      }
    })
  }
  return (await runContext).newPage()
}

export async function closeRunPages() {
  const context = runContext
  if (!context) {
    return
  }
  const releases = await Promise.all(
    Array.from({ length: runPageLimit }, () => runSlot()),
  )
  try {
    if (runContext === context) {
      runContext = undefined
      idlePages.length = 0
    }
    await (await context.catch(() => undefined))?.close()
  } finally {
    for (const release of releases) {
      release()
    }
  }
}

/**
 * Takes a run page off the run's document before the run returns: its HMR
 * client would otherwise reload it on the next full reload and interrupt the
 * next run. A page that cannot leave is closed.
 */
async function leaveRunDocument(page: Page): Promise<boolean> {
  try {
    await page.goto('about:blank', { timeout: 5000 })
    return true
  } catch {
    await page.close().catch(() => {})
    return false
  }
}

export interface PageRun<T = unknown> {
  /** The JSON value the script returned. */
  result: T
  /** Uncaught errors of the page and its `console.error` output. */
  errors: Array<string>
  /** Every console message of the page during the run, as `type: text`. */
  console: Array<string>
}

/**
 * Runs client code in a pooled page held by this run alone: loads `pageUrl`
 * fresh, imports `moduleUrl` (real ES module linking), and runs `script` (an
 * async function body with the namespace as `module`), returning its JSON
 * value. A throw rejects, with the page's errors and console.
 */
export async function runInPage<T = unknown>(
  input: PageRunInput,
): Promise<PageRun<T>> {
  const release = await runSlot()
  let page: Page | undefined
  try {
    page = await takeRunPage()
    return await runOnPage<T>(page, input)
  } finally {
    // The run returns once its page left the run's document (see
    // `leaveRunDocument`); then another run may have it
    if (page && (await leaveRunDocument(page))) {
      idlePages.push(page)
    }
    release()
  }
}

export interface PageRunInput {
  pageUrl: string
  moduleUrl?: string
  script?: string
  timeout?: number
}

/** A run of `runInPage` on a page the caller holds. */
export async function runOnPage<T = unknown>(
  page: Page,
  input: PageRunInput,
): Promise<PageRun<T>> {
  const errors: Array<string> = []
  const messages: Array<string> = []
  const onError = (error: Error) => {
    errors.push(error.stack ?? error.message)
  }
  const onConsole = (message: ConsoleMessage) => {
    messages.push(`${message.type()}: ${message.text()}`)
    if (message.type() === 'error' && !faviconMiss(message)) {
      errors.push(message.text())
    }
  }
  const timeout = input.timeout ?? 15_000
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Vite's HMR client: `connected`, then a `full-reload` Vite kept while no page was connected. */
  let viteSocket = false as boolean
  let connected!: () => void
  const connecting = new Promise<void>((resolve) => (connected = resolve))
  let keptReload: Promise<unknown> | undefined
  const onWebSocket = (socket: WebSocket) => {
    // (Vite's HMR socket: its URL carries the server's token)
    if (!new URL(socket.url()).searchParams.has('token')) {
      return
    }
    viteSocket = true
    socket.on('framereceived', ({ payload }) => {
      const { type } = (() => {
        try {
          return JSON.parse(String(payload)) as { type?: string }
        } catch {
          return {}
        }
      })()
      if (type === 'connected') {
        connected()
      } else if (type === 'full-reload' && keptReload === undefined) {
        // (the reloaded document, once it loaded)
        keptReload = page
          .waitForEvent('framenavigated', {
            predicate: (frame) => frame === page.mainFrame(),
            timeout: 0,
          })
          .then(() => page.waitForLoadState('load'))
        keptReload.catch(() => {})
      }
    })
  }
  page.on('pageerror', onError)
  page.on('console', onConsole)
  page.on('websocket', onWebSocket)
  try {
    await load(page, input.pageUrl, timeout)
    // An import or a script that never settles must not hold the page (and
    // every later run) forever: the run fails after `timeout`, and leaving
    // the document ends the script.
    const bound = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new SettleTimeout(
              `the import and script did not settle within ${timeout} ms`,
            ),
          ),
        timeout,
      )
    })
    bound.catch(() => {})
    // A reload Vite kept for the next page comes right after `connected`
    // (one write of the server; a round trip of the page reports what came
    // with it): the run is the reloaded document's. Any other reload or
    // navigation during the run fails it.
    const reloadKept = async (error?: unknown) => {
      if (keptReload) {
        await Promise.race([keptReload, bound])
      } else if (error !== undefined) {
        throw error
      }
    }
    await reloadKept()
    // (Vite's client of the document, which may connect once it loaded)
    const viteClient =
      viteSocket ||
      (await page
        .evaluate(
          () => document.querySelector('script[src*="/@vite/client"]') !== null,
        )
        .catch(async (error: unknown) => {
          await reloadKept(error)
          return true
        }))
    if (viteClient) {
      await Promise.race([connecting, bound])
      await page.evaluate('0').catch(reloadKept)
      await reloadKept()
    }
    // A string, run as the page's own code: a function would be
    // serialised from this module as the test runner transformed it
    // (its `import()` rewritten for Node)
    const evaluated = page.evaluate(
      `(async () => {\nconst module = ${
        input.moduleUrl === undefined
          ? 'undefined'
          : `await import(${JSON.stringify(input.moduleUrl)})`
      }\n${input.script ?? ''}\n})()`,
    )
    evaluated.catch(() => {})
    const result = (await Promise.race([evaluated, bound])) as T
    return { result, errors, console: messages }
  } catch (error) {
    throw new Error(
      [
        `the page run of ${input.moduleUrl ?? input.pageUrl} failed: ${(error as Error).message}`,
        `errors:\n${errors.join('\n') || '(none)'}`,
        `console:\n${messages.join('\n') || '(none)'}`,
      ].join('\n'),
      { cause: error },
    )
  } finally {
    clearTimeout(timer)
    page.off('pageerror', onError)
    page.off('console', onConsole)
    page.off('websocket', onWebSocket)
  }
}

/** Navigates `page` to `url`; a load timeout is a `SettleTimeout`. */
async function load(page: Page, url: string, timeout?: number) {
  try {
    await page.goto(url, { timeout })
  } catch (error) {
    throw error instanceof Error && error.name === 'TimeoutError'
      ? new SettleTimeout(`the page did not load ${url}: ${error.message}`, {
          cause: error,
        })
      : error
  }
}

/** Opens `url` in a new Chromium page and resolves once it loaded. */
export async function openPage(
  url: string,
  options: {
    /** Runs before any of the page's own scripts, on every load (`addInitScript`). */
    initScript?: string
    /**
     * The document of `url` instead of the server's answer. Not for HMR checks:
     * the dev server's HMR client and refresh preamble are not in it.
     */
    html?: string
  } = {},
): Promise<BrowserPage> {
  const release = await openSlot()
  let context: BrowserContext
  try {
    context = await (await launch()).newContext()
  } catch (error) {
    release()
    throw error
  }
  let closed: Promise<void> | undefined
  const close = () => {
    closed ??= context.close().finally(release)
    return closed
  }
  let page: Page
  let loads = 0
  const errors: Array<string> = []
  const messages: Array<string> = []
  try {
    if (options.initScript !== undefined) {
      await context.addInitScript(options.initScript)
    }
    const { html } = options
    if (html !== undefined) {
      await context.route(url, (route) =>
        route.fulfill({ contentType: 'text/html', body: html }),
      )
    }
    page = await context.newPage()
    page.on('load', () => {
      loads++
    })
    page.on('pageerror', (error) => {
      errors.push(error.stack ?? error.message)
    })
    page.on('console', (message) => {
      messages.push(`${message.type()}: ${message.text()}`)
      if (message.type() === 'error' && !faviconMiss(message)) {
        errors.push(message.text())
      }
    })
    await page.exposeFunction('__harnessInFlight', trackRequests({ page }))
    await load(page, url)
  } catch (error) {
    await close().catch(() => {})
    throw error
  }

  const text = async (selector = 'body', timeout?: number) =>
    (await page
      .locator(selector)
      .first()
      .textContent(timeout === undefined ? {} : { timeout })) ?? ''

  return {
    page,
    loads: () => loads,
    errors,
    console: messages,
    text: (selector) => text(selector),
    waitForText: async (
      expected,
      { selector = 'body', timeout = 15_000 } = {},
    ) => {
      const hasText =
        typeof expected === 'string'
          ? new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          : expected
      await page
        .locator(selector)
        .first()
        .filter({ hasText })
        .waitFor({ state: 'attached', timeout })
        .catch(async (error: Error) => {
          error.message = [
            error.message,
            `it shows: ${JSON.stringify(await text(selector, 1).catch(() => ''))}`,
            `page loads: ${loads}`,
            `errors:\n${errors.join('\n') || '(none)'}`,
            `console:\n${messages.join('\n') || '(none)'}`,
          ].join('\n')
          throw error
        })
    },
    close,
  }
}
