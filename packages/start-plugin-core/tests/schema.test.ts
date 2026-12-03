import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseStartConfig as parseViteStartConfig } from '../src/vite/schema'
import { parseStartConfig as parseRsbuildStartConfig } from '../src/rsbuild/schema'

const root = process.cwd()
const corePluginOpts = { framework: 'react' as const }

describe('start config schema', () => {
  test('uses Start route defaults relative to srcDirectory', () => {
    const config = parseViteStartConfig({}, corePluginOpts, root)

    expect(config.router.routesDirectory).toBe(
      path.resolve(root, 'src', 'routes'),
    )
    expect(config.router.generatedRouteTree).toBe(
      path.resolve(root, 'src', 'routeTree.gen.ts'),
    )
  })

  test('uses router path overrides relative to srcDirectory', () => {
    const config = parseRsbuildStartConfig(
      {
        srcDirectory: 'app',
        router: {
          routesDirectory: 'pages',
          generatedRouteTree: 'routes.gen.ts',
        },
      },
      corePluginOpts,
      root,
    )

    expect(config.router.routesDirectory).toBe(
      path.resolve(root, 'app', 'pages'),
    )
    expect(config.router.generatedRouteTree).toBe(
      path.resolve(root, 'app', 'routes.gen.ts'),
    )
  })

  test('an explicit undefined router option is the option left out', () => {
    const config = parseViteStartConfig(
      {
        srcDirectory: 'app',
        router: { routesDirectory: undefined, generatedRouteTree: undefined },
      },
      corePluginOpts,
      root,
    )

    expect(config.router.routesDirectory).toBe(
      path.resolve(root, 'app', 'routes'),
    )
    expect(config.router.generatedRouteTree).toBe(
      path.resolve(root, 'app', 'routeTree.gen.ts'),
    )
  })

  test('an explicit undefined router option keeps the tsr.config.json value', () => {
    const appRoot = mkdtempSync(path.join(tmpdir(), 'tanstack-start-schema-'))
    try {
      writeFileSync(
        path.join(appRoot, 'tsr.config.json'),
        JSON.stringify({
          routesDirectory: './app/pages',
          quoteStyle: 'double',
          routeToken: 'layout',
        }),
      )
      const config = parseRsbuildStartConfig(
        {
          srcDirectory: 'app',
          router: {
            routesDirectory: undefined,
            quoteStyle: undefined,
            routeToken: undefined,
          },
        },
        corePluginOpts,
        appRoot,
      )

      expect(config.router.routesDirectory).toBe(
        path.resolve(appRoot, 'app', 'pages'),
      )
      expect(config.router.quoteStyle).toBe('double')
      expect(config.router.routeToken).toBe('layout')
    } finally {
      rmSync(appRoot, { recursive: true, force: true })
    }
  })
})
