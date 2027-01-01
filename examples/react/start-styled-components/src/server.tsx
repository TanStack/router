import { renderSsrHtmlResponse } from '@tanstack/react-router/ssr/server'
import {
  StartServer,
  createServerEntry,
  createStartHandler,
} from '@tanstack/react-start/server'
import { renderToString } from 'react-dom/server'
import { ServerStyleSheet } from 'styled-components'

export default createServerEntry({
  fetch: createStartHandler(({ router, responseHeaders }) =>
    renderSsrHtmlResponse({
      router,
      responseHeaders,
      render() {
        const sheet = new ServerStyleSheet()
        try {
          const html = renderToString(
            sheet.collectStyles(<StartServer router={router} />),
          )
          return html.replace('</head>', () => sheet.getStyleTags() + '</head>')
        } finally {
          sheet.seal()
        }
      },
    }),
  ),
})
