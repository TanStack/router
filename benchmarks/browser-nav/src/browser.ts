import { chromium } from '@playwright/test'
import { UsageError, onCleanup } from './util.ts'
import type { Browser } from '@playwright/test'

export const BROWSER_MODES = ['headless', 'headless-shell', 'headed'] as const
export type BrowserMode = (typeof BROWSER_MODES)[number]

export interface BrowserInfo {
  mode: BrowserMode
  version: string
  /** The browser's command line, as Chrome reports it. */
  commandLine: string
  /** `chrome://gpu`: GPU devices and the graphics feature status. */
  gpu: { devices: Array<string>; featureStatus: Record<string, string> }
}

/** `--browser-mode A[,B]`: the modes of the baseline and candidate arms. */
export function browserModes(raw: string | undefined, headed: boolean) {
  if (raw !== undefined && headed) {
    throw new UsageError('Pass either --headed or --browser-mode')
  }
  const modes = (raw ?? (headed ? 'headed' : 'headless'))
    .split(',')
    .map((mode) => mode.trim())
  if (
    modes.length > 2 ||
    modes.some(
      (mode) => !(BROWSER_MODES as ReadonlyArray<string>).includes(mode),
    )
  ) {
    throw new UsageError(
      `--browser-mode takes one or two of ${BROWSER_MODES.join(', ')}`,
    )
  }
  return {
    baseline: modes[0] as BrowserMode,
    candidate: (modes[1] ?? modes[0]) as BrowserMode,
  }
}

async function launch(
  name: 'chromium' | 'chrome',
  mode: BrowserMode,
): Promise<{ browser: Browser; info: BrowserInfo }> {
  if (mode === 'headless-shell' && name === 'chrome') {
    throw new UsageError(
      '--browser-mode headless-shell needs --browser chromium',
    )
  }
  const browser = await chromium.launch({
    // Without a channel, Playwright's headless mode is chrome-headless-shell.
    channel: mode === 'headless-shell' ? undefined : name,
    headless: mode !== 'headed',
    args: ['--enable-benchmarking'],
    // Our signal handlers close the browser after releasing everything else.
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  })
  onCleanup(() => browser.close())
  const cdp = await browser.newBrowserCDPSession()
  const { gpu, commandLine } = await cdp.send('SystemInfo.getInfo')
  await cdp.detach()
  return {
    browser,
    info: {
      mode,
      version: browser.version(),
      commandLine,
      gpu: {
        devices: gpu.devices.map((device) => device.deviceString),
        featureStatus: gpu.featureStatus as Record<string, string>,
      },
    },
  }
}

/** One browser per distinct mode; both arms share it when the modes match. */
export async function launchBrowsers(
  name: 'chromium' | 'chrome',
  modes: { baseline: BrowserMode; candidate: BrowserMode },
) {
  const baseline = await launch(name, modes.baseline)
  const candidate =
    modes.candidate === modes.baseline
      ? baseline
      : await launch(name, modes.candidate)
  return { baseline, candidate }
}

export function describeBrowser(info: BrowserInfo) {
  const compositing =
    info.gpu.featureStatus.gpu_compositing === 'enabled' ? 'GPU' : 'software'
  return `${info.version} ${info.mode}, ${compositing} compositing`
}
