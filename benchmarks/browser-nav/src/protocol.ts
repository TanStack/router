// Types shared by the Node runner and the in-page bench client.

export type CacheState = 'cold' | 'cached' | 'warm'

export type SplitGrouping = Array<Array<'loader' | 'component'>>

export interface RouteKind {
  kind: string
  /** Code split groupings for this route (`[]` keeps everything in the route file). */
  groupings: SplitGrouping
  /** JS chunks the route fetches on its first visit. */
  chunks: number
}

export interface Step {
  /** Row label in reports, unique per scenario. */
  name: string
  kind: string
  /** `data-testid` of the link to click. */
  click: string
  /** Marker id the target route renders. */
  expect: string
  /** True when the route has not been visited yet in the current document. */
  firstVisit: boolean
  /** Hover the link this long (ms) before clicking, e.g. so intent preloading can start. */
  hoverMs?: number
  /** Expect one split module and one loader invocation for this interaction. */
  splitPreload?: 'disabled' | 'intent' | 'idle-hover' | 'idle-hover-fast'
  /**
   * `data-testid` of a link clicked just before `click`: this step's click
   * interrupts that navigation, which is not measured and must never render.
   */
  interrupts?: string
}

export type Metric = 'paint' | 'commit'

export interface Scenario {
  name: string
  description: string
  /** Default CPU throttling rate. */
  cpu: number
  /** Warm metrics that gate `--fail-on-regression`, per step. */
  primary: Array<Metric>
  /** False when no route has its own chunk (no cold or cached laps). */
  chunks: boolean
  routes: Record<string, RouteKind>
  steps: Array<Step>
  /** Options passed to `tanstackRouter()` besides target and paths. */
  plugin: Record<string, unknown>
  /** Only run when named with `--scenario` (not part of the default run). */
  extra?: boolean
}

export interface JsFetch {
  name: string
  transferSize: number
  /** responseStart − requestStart, ms. */
  wait: number
  /** Request start and response end, ms after the click. */
  start: number
  end: number
}

/** One measured click, as collected from the page. All times are ms after the click. */
export interface ClickRecord {
  seq: number
  markerId: string | null
  paint: number | null
  present: number | null
  commit: number | null
  loaderStart: number | null
  loaderEnd: number | null
  /** When this click's loader saw its abort signal fire. */
  aborted: number | null
  /** The last preload of the clicked path since the previous click (negative: before it). */
  preloadStart: number | null
  preloadEnd: number | null
  firstRaf: number | null
  /** The frame interval right after the click (between the first two frames). */
  frame: number | null
  beforeNavigate: number | null
  resolved: number | null
  rendered: number | null
  softNav: number | null
  /** Event Timing of the click (only interactions ≥ 16 ms are reported). */
  /** Rounded Event Timing duration of the click alone, not page-level INP. */
  clickDuration: number | null
  inputDelay: number | null
  processing: number | null
  presentationDelay: number | null
  /** performance.now() of the click (for trace matching). */
  clickAt: number
  /** Pointer entry and loader observations for split preloading steps. */
  split?: {
    hover: number
    calls: number
    source: 'click' | 'intent' | 'hover'
  }
  /** Completed `.js` resources; split preloads can start before the click. */
  js: Array<JsFetch>
}

export type Signal =
  | {
      type: 'ready'
      variant: string
      frameInterval: number
      display: {
        devicePixelRatio: number
        visibility: string
        focused: boolean
      }
    }
  | { type: 'done'; seq: number }

declare global {
  interface Window {
    __tsrBench?: { collect: () => Array<ClickRecord> }
    __tsrBenchSignal?: (signal: Signal) => void
    __TSR_BENCH_OVERLAY__?: boolean
  }
}
