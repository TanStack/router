import path from 'node:path'
import { readFileSync } from 'node:fs'
import { rspack } from '@rsbuild/core'
import { describe, expect, it } from 'vitest'
import { getConfig } from '../src'
import { TanStackRouterGeneratorRspack } from '../src/rspack'
import type { Config } from '../src'

describe('getConfig', () => {
  const testCases = [
    {
      name: 'inline config',
      inlineConfig: {
        target: 'solid',
        autoCodeSplitting: false,
      } as Partial<Config>,
      withJson: false,
    },
    {
      name: `inline config and relative paths`,
      inlineConfig: {
        target: 'solid',
        autoCodeSplitting: false,
        routesDirectory: 'src/paths',
        generatedRouteTree: 'src/tree/routeTree.gen.ts',
      } as Partial<Config>,
      withJson: false,
    },
    {
      name: `inline config and "./" form relative paths`,
      inlineConfig: {
        target: 'solid',
        autoCodeSplitting: true,
        routesDirectory: './src/paths',
        generatedRouteTree: './src/tree/routeTree.gen.ts',
      } as Partial<Config>,
      withJson: false,
    },
    {
      name: 'inline config and absolute paths',
      inlineConfig: {
        target: 'solid',
        autoCodeSplitting: false,
        routesDirectory: '/src/paths',
        generatedRouteTree: '/src/tree/routeTree.gen.ts',
      } as Partial<Config>,
      withJson: false,
    },
    {
      name: 'json config',
      inlineConfig: {} as Partial<Config>,
      withJson: true,
    },
    {
      name: 'combination of json and inline config',
      inlineConfig: {
        target: 'react',
        autoCodeSplitting: true,
        routesDirectory: './src/paths',
        generatedRouteTree: './src/tree/routeTree.gen.ts',
      } as Partial<Config>,
      withJson: true,
    },
  ]

  it.each(testCases)('must resolve $name', ({ inlineConfig, withJson }) => {
    const rootPath = withJson ? 'withJson' : 'withoutJson'
    const root = path.resolve(import.meta.dirname, 'config', rootPath)

    const jsonConfig = withJson
      ? JSON.parse(readFileSync(path.resolve(root, 'tsr.config.json'), 'utf-8'))
      : undefined

    const routesPath =
      inlineConfig.routesDirectory ??
      jsonConfig?.routesDirectory ??
      'src/routes'

    const routeTreePath =
      inlineConfig.generatedRouteTree ??
      jsonConfig?.generatedRouteTree ??
      'src/routeTree.gen.ts'

    const routesDirectory = path.resolve(
      import.meta.dirname,
      'config',
      rootPath,
      routesPath,
    )

    const generatedRouteTree = path.resolve(
      import.meta.dirname,
      'config',
      rootPath,
      routeTreePath,
    )

    const resolvedConfig = getConfig(inlineConfig, root)

    expect(resolvedConfig).toEqual(
      expect.objectContaining({
        ...jsonConfig,
        ...inlineConfig,
        routesDirectory,
        generatedRouteTree,
      }),
    )
  })
})

it('applies generator defaults to lazy Rspack options', async () => {
  const compiler = rspack({
    plugins: [TanStackRouterGeneratorRspack(() => ({ disableLogging: true }))],
  })

  await new Promise<void>((resolve, reject) => {
    compiler.close((error) => {
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    })
  })
})
