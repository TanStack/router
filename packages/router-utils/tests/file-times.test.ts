/**
 * Filesystem assumption behind `RawFactsCache.readChange`'s empty-read rule:
 * truncating a file moves its modification time, or the clock stamps whole
 * seconds (treated as unknown).
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { fileModifiedAt } from '../src/compiler'

it('truncating an empty file moves its modification time, or the clock is whole seconds', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsr-file-times-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'a.ts')
  writeFileSync(file, '')
  const before = await fileModifiedAt(file)
  await new Promise((resolve) => setTimeout(resolve, 20))
  writeFileSync(file, '')
  const after = await fileModifiedAt(file)
  expect(before).not.toBeNull()
  expect(after).not.toBeNull()
  expect(after !== before || before! % 1000 === 0).toBe(true)
})
