/** The `nested` fixture's `tests.test-d.ts` passes on its generated tree (SPEC J1.13). */
import path from 'node:path'
import { expect } from 'vitest'
import { Generator } from '../../src'
import { fixtureConfig } from '../generator-fixture'
import { typeErrorsOfModules } from '../type-check'
import { test } from '../test'

test('the "nested" route tree types the router APIs of its type tests', async ({
  copyFixture,
}) => {
  const dir = await copyFixture('nested')
  const config = {
    ...fixtureConfig('nested', dir),
    tmpDir: path.join(dir, 'tmp'),
  }
  await new Generator({ config, root: dir }).run()
  const typeTests = path.join(dir, 'tests.test-d.ts')
  expect(typeErrorsOfModules([typeTests]).get(typeTests)).toEqual([])
})
