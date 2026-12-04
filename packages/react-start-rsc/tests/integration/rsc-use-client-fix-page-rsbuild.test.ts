/** The import-protection report's fixes for a `'use client'` component, on an Rsbuild build. */
import { describe, test } from 'vitest'
import { expectPrintedFixesWork } from './rsc-use-client-fix-cases'
import { openRscPage, startRscRsbuildPreviewServer } from './rsc-serial'

describe('Rsbuild build with RSC', () => {
  test("the fixes a report prints for a *.client.* 'use client' component, applied as written, build and work in the browser", async () => {
    await expectPrintedFixesWork(startRscRsbuildPreviewServer, openRscPage)
  })
})
