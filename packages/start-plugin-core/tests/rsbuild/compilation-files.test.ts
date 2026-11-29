/**
 * A modified file an Rsbuild compiler is told about is an edit, a creation (re-resolving failed imports) or nothing.
 * Under RSC, Rspack tells the client compiler about server files it never read: a creation only when no
 * environment depended on it. Reads `CompilationFiles` directly: the race needs a timed dev server otherwise.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { CompilationFiles } from '../../src/rsbuild/compiler-session'

const file = (name: string) => path.join('/app/src', name)

describe('a file event of an Rsbuild environment', () => {
  test('before the environment compiled, a modified file is an edit', () => {
    const files = new CompilationFiles()
    files.record('ssr', [file('Posts.tsx')], [])
    expect(files.eventOf('client', file('Other.tsx'))).toBe('change')
  })

  test('a file only another environment depended on is an edit, not a creation', () => {
    const files = new CompilationFiles()
    files.record('ssr', [file('Posts.tsx')], [])
    files.record('client', [file('client.tsx')], [])
    expect(files.eventOf('client', file('Posts.tsx'))).toBe('change')
    expect(files.eventOf('ssr', file('client.tsx'))).toBe('change')
  })

  test.each([
    [
      'a file no environment depended on was created',
      'ssr',
      'Posts.tsx',
      'New.tsx',
    ],
    [
      'a compilation replaces what the environment depended on',
      'client',
      'Old.tsx',
      'Old.tsx',
    ],
  ])('%s', (_, environment, before, created) => {
    const files = new CompilationFiles()
    files.record(environment, [file(before)], [])
    files.record('client', [file('client.tsx')], [])
    expect(files.eventOf('client', file(created))).toBe('add')
  })

  test('a directory a compilation watched is no file event', () => {
    const files = new CompilationFiles()
    files.record('client', [file('client.tsx')], [file('styles')])
    files.record('ssr', [], [])
    expect(files.eventOf('client', file('styles'))).toBe(null)
    expect(files.eventOf('ssr', file('styles'))).toBe(null)
  })
})
