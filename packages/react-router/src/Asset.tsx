'use client'

import * as React from 'react'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { useHydrated } from './ClientOnly'
import type { RouterManagedTag } from '@tanstack/router-core'

const INLINE_CSS_HYDRATION_ATTR = 'data-tsr-inline-css'

interface ScriptAttrs {
  [key: string]: string | boolean | undefined
  src?: string
  suppressHydrationWarning?: boolean
}

const noopScriptHandler = () => {}

function setScriptAttrs(
  script: HTMLScriptElement,
  attrs: ScriptAttrs | undefined,
) {
  if (!attrs) {
    return
  }

  for (const [key, value] of Object.entries(attrs)) {
    if (
      key !== 'suppressHydrationWarning' &&
      value !== undefined &&
      value !== false
    ) {
      script.setAttribute(key, value === true ? '' : value)
    }
  }
}

export function Asset(
  asset: RouterManagedTag & {
    nonce?: string
    preventScriptHoist?: boolean
  },
): React.ReactElement | null {
  const { attrs, children, nonce, preventScriptHoist } = asset
  // React 19 compares this object by reference before assigning innerHTML.
  const innerHTML = React.useMemo(
    () => (children === undefined ? undefined : { __html: children }),
    [children],
  )

  switch (asset.tag) {
    case 'title':
      return (
        <title {...attrs} suppressHydrationWarning>
          {children}
        </title>
      )
    case 'meta':
      return <meta {...attrs} suppressHydrationWarning />
    case 'link':
      return (
        <link
          {...attrs}
          precedence={
            attrs?.precedence ??
            (attrs?.rel === 'stylesheet' ? 'default' : undefined)
          }
          nonce={nonce}
          suppressHydrationWarning
        />
      )
    case 'style':
      if (
        asset.inlineCss &&
        (process.env.TSS_INLINE_CSS_ENABLED === 'true' ||
          (process.env.TSS_INLINE_CSS_ENABLED === undefined && isServer))
      ) {
        return (
          <InlineCssStyle attrs={attrs} nonce={nonce}>
            {children}
          </InlineCssStyle>
        )
      }

      return (
        <style {...attrs} dangerouslySetInnerHTML={innerHTML} nonce={nonce} />
      )
    case 'script':
      return (
        <Script attrs={attrs} preventScriptHoist={preventScriptHoist}>
          {children}
        </Script>
      )
    default:
      return null
  }
}

function InlineCssStyle({
  attrs,
  children,
  nonce,
}: {
  attrs?: Record<string, any>
  children?: RouterManagedTag['children']
  nonce?: string
}) {
  const isInlineCssPlaceholder = children === undefined
  const [hydratedInlineCss] = React.useState(() => {
    if (!isInlineCssPlaceholder || typeof document === 'undefined') {
      return undefined
    }

    return (
      document.querySelector<HTMLStyleElement>(
        `style[${INLINE_CSS_HYDRATION_ATTR}]`,
      )?.textContent ?? undefined
    )
  })
  const html = isInlineCssPlaceholder
    ? (hydratedInlineCss ?? '')
    : (children ?? '')
  const innerHTML = React.useMemo(() => ({ __html: html }), [html])

  return (
    <style
      {...attrs}
      {...{ [INLINE_CSS_HYDRATION_ATTR]: '' }}
      dangerouslySetInnerHTML={innerHTML}
      nonce={nonce}
      suppressHydrationWarning
    />
  )
}

function Script({
  attrs,
  children,
  preventScriptHoist,
}: {
  attrs?: ScriptAttrs
  children?: string
  preventScriptHoist?: boolean
}) {
  const router = useRouter()
  const innerHTML = React.useMemo(
    () => (children === undefined ? undefined : { __html: children }),
    [children],
  )
  const dataScript =
    typeof attrs?.type === 'string' &&
    attrs.type !== '' &&
    attrs.type !== 'text/javascript' &&
    attrs.type !== 'module'

  if (
    process.env.NODE_ENV !== 'production' &&
    attrs?.src &&
    typeof children === 'string' &&
    children.trim().length
  ) {
    console.warn(
      '[TanStack Router] <Script> received both `src` and `children`. The `children` content will be ignored. Remove `children` or remove `src`.',
    )
  }

  if (isServer ?? router.isServer) {
    if (attrs?.src && preventScriptHoist) {
      // Keep the client entry after dehydration instead of letting React hoist it.
      return (
        <script
          {...attrs}
          onLoad={noopScriptHandler}
          suppressHydrationWarning
        />
      )
    }
    return renderScript()
  }

  // Only inline data keeps its server markup after hydration.
  const keepMarkup = dataScript && !attrs?.src
  // eslint-disable-next-line react-hooks/rules-of-hooks -- client only
  const hydrated = useHydrated(!keepMarkup)

  // eslint-disable-next-line react-hooks/rules-of-hooks -- client only
  React.useEffect(() => {
    if (dataScript) {
      return
    }

    if (attrs?.src) {
      // Anchors resolve relative URLs and preserve invalid URLs without throwing.
      const link = document.createElement('a')
      link.href = attrs.src
      const normSrc = link.href
      for (const el of document.scripts) {
        if (el.src === normSrc) {
          return
        }
      }

      const script = document.createElement('script')

      setScriptAttrs(script, attrs)

      document.head.appendChild(script)

      return () => script.remove()
    }

    if (typeof children === 'string') {
      const typeAttr =
        typeof attrs?.type === 'string' ? attrs.type : 'text/javascript'
      const nonceAttr =
        typeof attrs?.nonce === 'string' ? attrs.nonce : undefined
      for (const el of document.scripts) {
        if (el.hasAttribute('src')) {
          continue
        }

        const sType = el.getAttribute('type') ?? 'text/javascript'
        const sNonce = el.getAttribute('nonce') ?? undefined
        if (
          el.textContent === children &&
          sType === typeAttr &&
          sNonce === nonceAttr
        ) {
          return
        }
      }

      const script = document.createElement('script')
      script.textContent = children
      setScriptAttrs(script, attrs)

      document.head.appendChild(script)

      return () => script.remove()
    }

    return undefined
  }, [attrs, children, dataScript])

  return hydrated && !keepMarkup ? null : renderScript()

  function renderScript() {
    if (attrs?.src) {
      return <script {...attrs} suppressHydrationWarning />
    }
    return typeof children === 'string' ? (
      <script
        {...attrs}
        suppressHydrationWarning
        dangerouslySetInnerHTML={innerHTML}
      />
    ) : null
  }
}
