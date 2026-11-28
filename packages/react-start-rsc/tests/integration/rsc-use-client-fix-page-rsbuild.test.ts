/**
 * The fixes an import-protection report suggests for a browser-only
 * `'use client'` component a server component renders, applied as the
 * report gives them, in an Rsbuild production build with RSC
 * (rsc-use-client-fix-cases.ts).
 */
import { describe, test } from 'vitest'
import { expectPrintedFixesWork } from './rsc-use-client-fix-cases'
import { openRscPage, startRscRsbuildPreviewServer } from './rsc-serial'

describe('Rsbuild build with RSC', () => {
  test("the fixes a report prints for a *.client.* 'use client' component, applied as written, build and work in the browser", async () => {
    await expectPrintedFixesWork(startRscRsbuildPreviewServer, openRscPage)
  })
})
