/**
 * Assumption test of Vite's module graph (undocumented): a module only
 * imported, never requested, has `isSelfAccepting` unset in every environment
 * and its edit sends the page nothing. The Vite hosts' hot update
 * (router-utils `hosts/vite.ts`, `liveModules`) relies on it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { afterEach, expect, test } from 'vitest'
import { createServer } from 'vite'
import { runDirectory } from '@tanstack/compiler-test-utils/run-directory'
import type { HotPayload, Plugin } from 'vite'

const roots: Array<string> = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('a module only imported, never requested, is not analysed and its edit sends nothing', async () => {
  const root = fs.mkdtempSync(path.join(runDirectory(), 'tsr-unanalysed-'))
  roots.push(root)
  const write = (name: string, text: string) =>
    fs.writeFileSync(path.join(root, name), text)
  write('a.ts', `export const load = () => import('./lazy')\n`)
  write('lazy.ts', `export const lazy = 1\n`)
  write('control.ts', `export const control = 1\n`)
  const sent: Array<HotPayload> = []
  const handled: Array<string> = []
  let notify = () => {}
  const record: Plugin = {
    name: 'test:record-updates',
    configureServer(server) {
      const hot = server.environments.client.hot
      const send = hot.send.bind(hot)
      hot.send = ((payload: HotPayload) => {
        sent.push(payload)
        notify()
        return send(payload)
      }) as typeof hot.send
    },
    hotUpdate({ file }) {
      if (this.environment.name === 'client') {
        handled.push(path.basename(file))
      }
    },
  }
  const server = await closeAtEnd(() =>
    createServer({
      root,
      configFile: false,
      envFile: false,
      appType: 'custom',
      clearScreen: false,
      logLevel: 'silent',
      cacheDir: path.join(root, 'node_modules/.vite'),
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { host: '127.0.0.1' },
      plugins: [record],
    }),
  )
  await server.listen()
  const client = server.environments.client
  await client.transformRequest('/a.ts')
  await client.transformRequest('/control.ts')
  const lazy = await client.moduleGraph.getModuleByUrl('/lazy.ts')
  expect(lazy).toBeDefined()
  expect(lazy!.isSelfAccepting).toBeUndefined()
  const ssr = server.environments.ssr
  await ssr.transformRequest('/a.ts')
  const ssrLazy = await ssr.moduleGraph.getModuleByUrl('/lazy.ts')
  expect(ssrLazy).toBeDefined()
  expect(ssrLazy!.isSelfAccepting).toBeUndefined()
  // (the watcher reports the edits in order: the control's payload comes last)
  const controlSent = new Promise<void>((resolve) => {
    notify = () => {
      if (handled.includes('control.ts')) {
        resolve()
      }
    }
  })
  write('lazy.ts', `export const lazy = 2\n`)
  await expect.poll(() => handled.includes('lazy.ts')).toBe(true)
  write('control.ts', `export const control = 2\n`)
  await controlSent
  expect(handled.slice(0, 2)).toEqual(['lazy.ts', 'control.ts'])
  expect(
    sent.filter((p) => p.type === 'update' || p.type === 'full-reload'),
  ).toHaveLength(1)
  await client.transformRequest('/lazy.ts')
  expect(typeof lazy!.isSelfAccepting).toBe('boolean')
  await ssr.transformRequest('/lazy.ts')
  expect(typeof ssrLazy!.isSelfAccepting).toBe('boolean')
})
