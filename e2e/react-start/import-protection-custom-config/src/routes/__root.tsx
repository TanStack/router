import {
  createRootRoute,
  HeadContent,
  Link,
  linkOptions,
  Scripts,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Import Protection Custom Config E2E' },
    ],
  }),
  shellComponent: RootDocument,
})

const navLinks = linkOptions([
  { to: '/', label: 'Home' },
  { to: '/backend-leak', label: 'Backend Leak' },
  { to: '/frontend-leak', label: 'Frontend Leak' },
])

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <nav>
          {navLinks.map((link, index) => (
            <span key={link.to}>
              {index > 0 ? ' | ' : null}
              <Link to={link.to}>{link.label}</Link>
            </span>
          ))}
        </nav>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
