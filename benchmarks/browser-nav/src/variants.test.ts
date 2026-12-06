import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertPinName } from './variants.ts'

test('pin names stay inside the pins directory', () => {
  for (const name of ['before', 'before.patch', 'v1_2-3']) {
    assert.doesNotThrow(() => assertPinName(name))
  }
  for (const name of ['', '.', '..', '.hidden', 'a/b', '../x']) {
    assert.throws(() => assertPinName(name), /Pin names/)
  }
})
