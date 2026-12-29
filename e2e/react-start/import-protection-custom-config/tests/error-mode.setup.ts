import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { startDevServer } from '@tanstack/router-e2e-utils'
import { chromium } from '@playwright/test'
import type { FullConfig } from '@playwright/test'

function captureBuild(cwd: string): void {
  const outFile = path.resolve(cwd, 'error-build-result.json')
  for (const f of ['error-build-result.json', 'error-build.log']) {
    const p = path.resolve(cwd, f)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }

  let stdout = ''
  let stderr = ''
  let exitCode = 0

  try {
    const output = execSync('pnpm build', {
      cwd,
      env: { ...process.env, BEHAVIOR: 'error' },
      timeout: 120_000,
      maxBuffer: 50 * 1024 * 1024,
    })
    stdout = output.toString()
  } catch (err: any) {
    exitCode = err.status ?? 1
    stdout = err.stdout?.toString() ?? ''
    stderr = err.stderr?.toString() ?? ''
  }

  const combined = stdout + '\n' + stderr
  fs.writeFileSync(
    outFile,
    JSON.stringify({ exitCode, stdout, stderr, combined }, null, 2),
  )
}

async function captureDevErrors(cwd: string): Promise<void> {
  const server = await startDevServer({
    cwd,
    env: { BEHAVIOR: 'error' },
  })

  try {
    const browser = await chromium.launch()
    try {
      const context = await browser.newContext()
      const page = await context.newPage()
      for (const route of ['/', '/backend-leak', '/frontend-leak']) {
        try {
          await page.goto(`${server.baseURL}${route}`, {
            waitUntil: 'load',
            timeout: 15_000,
          })
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 750))
      }
      await context.close()
    } finally {
      await browser.close()
    }

    await new Promise((r) => setTimeout(r, 750))
  } finally {
    await server.stop()
  }

  const combined = server.getLog()
  fs.writeFileSync(
    path.resolve(cwd, 'error-dev-result.json'),
    JSON.stringify(
      { exitCode: 0, stdout: combined, stderr: '', combined },
      null,
      2,
    ),
  )
}

export default async function globalSetup(config: FullConfig) {
  void config
  const cwd = path.resolve(import.meta.dirname, '..')

  captureBuild(cwd)
  await captureDevErrors(cwd)
}
