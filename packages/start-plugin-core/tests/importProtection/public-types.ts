/**
 * The public types of import protection as a user writes them. No entry exports `ViolationInfo`, so it is declared
 * from the import-protection guide and SPEC J6.5/J6.6.
 */
import type { TanStackStartInputConfig } from '../../src'

export type ImportProtectionOptions = NonNullable<
  TanStackStartInputConfig['importProtection']
>

export interface ViolationLocation {
  file?: string
  line: number
  column: number
}

export interface ViolationTraceStep {
  file: string
  line?: number
  column?: number
  specifier?: string
}

export interface ViolationInfo {
  env: string
  envType: 'client' | 'server'
  type: 'specifier' | 'file' | 'marker'
  pattern?: string | RegExp
  /** The raw import string. */
  specifier: string
  /** Absolute path of the importing file. */
  importer: string
  /** SPEC J6.5: optional. */
  importerLoc?: ViolationLocation
  resolved?: string
  trace: Array<ViolationTraceStep>
  snippet?: { lines: Array<string>; highlightLine: number; location: string }
}
