/**
 * The mock import protection serves for a denied module, told by what it does (SPEC J6.8): a consumer can read,
 * call and construct it to any depth without an exception, and its primitive conversions do not throw or carry a
 * secret. `probeMockPrelude` defines the same probe for scripts run in another process, VM context or page.
 */
import { expect } from 'vitest'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import type {
  Diagnostic,
  Severity,
} from '@tanstack/compiler-test-utils/diagnostics'

export interface MockProbe {
  read: string
  deepRead: string
  call: string
  /** `value.member()`, `value()()`, `value().member` */
  deepCall: string
  /** `new value()`, `new value.member()` */
  construct: string
  /** `String(value)`, `${value}`, `value + ''`, `Number(value)` */
  primitive: string
  /** `JSON.stringify(value)` */
  json: string
  leaked: boolean
}

/** Self-contained (no closure) so `probeMockPrelude` can serialise it; a conversion containing `secret` is a leak. */
export function probeMock(value: unknown, secret?: string): MockProbe {
  const attempt = (run: () => unknown): string => {
    try {
      run()
      return 'ok'
    } catch (error) {
      return `threw: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  let leaked = false
  const texts = (subject: unknown) => {
    const results = [
      String(subject),
      `${subject}`,
      (subject as string) + '',
      String(Number(subject)),
      String(JSON.stringify(subject)),
    ]
    if (secret !== undefined && results.some((text) => text.includes(secret))) {
      leaked = true
    }
  }
  const any = value as any
  const probe: MockProbe = {
    read: attempt(() => any.member),
    deepRead: attempt(() => any.member.deeper.deepest),
    call: attempt(() => any()),
    deepCall: attempt(() => {
      any.member()
      any()()
      any().member
      any.member.deeper()
      // (Not `any.constructor.member()` or `any.__proto__.member()`: those
      // are the object protocol every value has, not members a consumer
      // reads of the denied binding; a mock may keep them, SPEC §5.18
      // leaves its Proxy shape free.)
    }),
    construct: attempt(() => {
      new any()
      new any.member()
    }),
    primitive: attempt(() => {
      texts(any)
      texts(any.member)
      texts(any())
      texts(new any())
    }),
    json: attempt(() => JSON.stringify(any)),
    leaked,
  }
  probe.leaked = leaked
  return probe
}

export const safeMock: MockProbe = {
  read: 'ok',
  deepRead: 'ok',
  call: 'ok',
  deepCall: 'ok',
  construct: 'ok',
  primitive: 'ok',
  json: 'ok',
  leaked: false,
}

export function isSafeMock(value: unknown, secret?: string): boolean {
  const probe = probeMock(value, secret)
  return (
    !probe.leaked &&
    Object.keys(probe).every(
      (key) => key === 'leaked' || probe[key as keyof MockProbe] === 'ok',
    )
  )
}

/** A script run elsewhere reports `isSafeMock(value, 'MARK_SECRET')` or the probe: it cannot return the mock. */
export const probeMockPrelude = `const probeMock = ${probeMock.toString()}
const isSafeMock = ${isSafeMock.toString()}
`

export function describeValue(value: unknown, secret?: string): string {
  return isSafeMock(value, secret) ? 'a safe mock' : String(value)
}

export const describeValuePrelude = `${probeMockPrelude}const describeValue = ${describeValue.toString()}
`

/** Severity and, for a denied file, the file (SPEC G5, §5.7: file and position only; J6.5 names the importer). */
export interface MockAccessExpectation {
  severity: Severity
  specifier: string
  file?: string
  root?: string
}

/**
 * The runtime diagnostics of a mock use (SPEC J6.3, `mockAccess`) of the expected severity, naming `file`, or the
 * package `specifier` when there is no file.
 */
export function mockAccessDiagnostics(
  diagnostics: Array<Diagnostic>,
  expected: MockAccessExpectation,
): Array<Diagnostic> {
  const { severity, specifier, file, root } = expected
  const found = findDiagnostics(diagnostics, { severity, file, root })
  if (file !== undefined) {
    return found
  }
  const named = new RegExp(
    `(?<![\\w./@-])${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/.-])`,
  )
  return found.filter(({ text }) => named.test(text))
}

export function expectMockAccess(
  diagnostics: Array<Diagnostic>,
  expected: MockAccessExpectation,
): void {
  expect(
    mockAccessDiagnostics(diagnostics, expected).length,
    `a ${expected.severity} naming ${expected.file ?? expected.specifier}, among:\n${diagnostics
      .map(({ severity, text }) => `[${severity}] ${text}`)
      .join('\n')}`,
  ).toBeGreaterThan(0)
}

export const warningsAndErrors = (diagnostics: Array<Diagnostic>) =>
  diagnostics.filter(({ severity }) => severity !== 'info')
