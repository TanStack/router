/** The import-protection report's fixes for a `'use client'` component, on a Vite build. */
import { describe, test } from 'vitest'
import { expectPrintedFixesWork } from './rsc-use-client-fix-cases'
import { openRscPage, startRscPreviewServer } from './rsc-serial'

describe('Vite build with RSC', () => {
  test("the fixes a report prints for a *.client.* 'use client' component, applied as written, build and work in the browser", async () => {
    await expectPrintedFixesWork(startRscPreviewServer, openRscPage)
  })
})
