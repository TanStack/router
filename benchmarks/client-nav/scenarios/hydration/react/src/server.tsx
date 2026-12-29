import {
  createRequestHandler,
  defaultStreamHandler,
} from '@tanstack/react-router/ssr/server'
import { isServer } from '@tanstack/router-core/isServer'
import { createDiagnostics, serverUrl } from '../fixture'
import { createFixtureRouter } from './app'
import { createMatchRouter, createMatchView } from './matches'

export async function renderFixture(file: 'fixture' | 'matches' | 'split') {
  if ((isServer as boolean | undefined) !== true) {
    throw new Error('Fixture generation requires the production server build')
  }
  const diagnostics = createDiagnostics()
  const matches = file !== 'fixture'
  const fixture = matches
    ? createMatchRouter(
        true,
        diagnostics,
        createMatchView(diagnostics, 'from'),
        file === 'split' ? 0 : undefined,
      )
    : undefined
  if (file === 'split') {
    await fixture!.preload()
    if (!diagnostics.chunkReady) {
      throw new Error('Server must resolve the lazy component before rendering')
    }
  }
  const response = await createRequestHandler({
    createRouter: () =>
      fixture?.router ?? createFixtureRouter(true, diagnostics),
    request: new Request(`http://localhost${serverUrl}`),
  })(defaultStreamHandler)
  const html = await response.text()
  if (
    response.status !== 200 ||
    diagnostics.beforeLoads !== (matches ? 0 : 3) ||
    diagnostics.loaders !== (matches ? 1 : 2)
  ) {
    throw new Error(
      'SSR fixture did not execute its beforeLoad and loader functions',
    )
  }
  return html
}
