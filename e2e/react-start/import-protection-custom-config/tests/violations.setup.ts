import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startDevServer } from '@tanstack/router-e2e-utils'

import { extractViolationsFromLog } from './violations.utils'
import type { FullConfig } from '@playwright/test'
import type { Violation } from './violations.utils'

const routes = ['/', '/backend-leak', '/frontend-leak'] as const

const routeReadyTestIds: Record<string, string> = {
  '/': 'heading',
  '/backend-leak': 'backend-leak-heading',
  '/frontend-leak': 'frontend-leak-heading',
}

async function navigateAllRoutes(
  baseURL: string,
  browser: Awaited<ReturnType<typeof chromium.launch>>,
): Promise<void> {
  const context = await browser.newContext()
  const page = await context.newPage()

  for (const route of routes) {
    try {
      try {
        await page.goto(`${baseURL}${route}`, {
          waitUntil: 'networkidle',
          timeout: 15_000,
        })
      } catch {
        await page.goto(`${baseURL}${route}`, {
          waitUntil: 'load',
          timeout: 30_000,
        })
      }

      const testId = routeReadyTestIds[route]
      if (testId) {
        await page.getByTestId(testId).waitFor({ timeout: 10_000 })
      }
    } catch {
      // ignore navigation errors — we only care about server logs
    } finally {
      await new Promise((r) => setTimeout(r, 750))
    }
  }

  await context.close()
}

async function runDevPass(cwd: string): Promise<Array<Violation>> {
  const server = await startDevServer({
    cwd,
    env: { VITE_NODE_ENV: 'test' },
  })

  try {
    const browser = await chromium.launch()
    try {
      await navigateAllRoutes(server.baseURL, browser)
    } finally {
      await browser.close()
    }

    await new Promise((r) => setTimeout(r, 750))
  } finally {
    await server.stop()
  }

  return extractViolationsFromLog(server.getLog())
}

async function captureDevViolations(cwd: string): Promise<void> {
  const coldViolations = await runDevPass(cwd)

  fs.writeFileSync(
    path.resolve(cwd, 'violations.dev.json'),
    JSON.stringify(coldViolations, null, 2),
  )
}

export default async function globalSetup(config: FullConfig) {
  void config
  const cwd = path.resolve(import.meta.dirname, '..')

  // webServer.command writes build output to this file.
  const logFile = path.resolve(cwd, 'webserver-build.log')

  if (!fs.existsSync(logFile)) {
    fs.writeFileSync(path.resolve(cwd, 'violations.build.json'), '[]')
    return
  }

  const text = fs.readFileSync(logFile, 'utf-8')
  const violations = extractViolationsFromLog(text)
  fs.writeFileSync(
    path.resolve(cwd, 'violations.build.json'),
    JSON.stringify(violations, null, 2),
  )

  await captureDevViolations(cwd)
}
