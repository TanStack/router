/**
 * Each generator fixture's tree types the routes of generator-fixtures.ts:
 * ids, full paths and parents (SPEC J1.13). One program per tree, since each
 * augments the router's types globally.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { Generator } from '../../src'
import {
  conflictingFiles,
  copyFixture,
  fixtureConfig,
  fixtureNames,
  prepareFixture,
} from '../generator-fixture'
import { fixtureRoutes } from '../generator-fixtures'
import { routeTypeChecks } from '../real-router'
import { typeErrorsOfModules } from '../type-check'

export async function typeErrorsOfFixture(appRoot: string, name: string) {
  const dir = await copyFixture(appRoot, name)
  const config = { ...fixtureConfig(name, dir), tmpDir: path.join(dir, 'tmp') }
  await prepareFixture(name, dir)
  await new Generator({ config, root: dir }).run()
  const checks = path.join(dir, 'route-checks.ts')
  await fs.writeFile(
    checks,
    routeTypeChecks(
      `./${path.relative(dir, config.generatedRouteTree).replace(/\.ts$/, '')}`,
      fixtureRoutes[name]!,
    ),
  )
  // The tree's own errors count where its header leaves checking on.
  const tree = path.resolve(config.generatedRouteTree)
  const errors = typeErrorsOfModules([checks, tree], ['lib.es2022.d.ts'])
  return [
    ...errors.get(checks)!,
    ...errors.get(tree)!.map((error) => `${path.basename(tree)}: ${error}`),
  ]
}

export async function typedFixtureNames() {
  return (await fixtureNames()).filter(
    (name) => !conflictingFiles(name) && !fixtureConfig(name).disableTypes,
  )
}
