import { createFileRoute } from '@tanstack/react-router'
import cssUrl from '../styles/url-styles.css?url'
import scssUrl from '../styles/url-styles.scss?url'

export const Route = createFileRoute('/css-url')({
  head: () => ({
    links: [
      { rel: 'stylesheet', href: cssUrl },
      { rel: 'stylesheet', href: scssUrl },
    ],
  }),
  component: CssUrlRoute,
})

function CssUrlRoute() {
  return (
    <main>
      <div className="css-url-box" data-testid="css-url-box">
        CSS ?url stylesheet
      </div>
      <div className="scss-url-box" data-testid="scss-url-box">
        SCSS ?url stylesheet
      </div>
    </main>
  )
}
