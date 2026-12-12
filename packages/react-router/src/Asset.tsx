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
  const { attrs, children, nonce } = asset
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
      return <Script asset={asset} innerHTML={innerHTML} />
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
  asset,
  innerHTML,
}: {
  asset: {
    attrs?: ScriptAttrs
    children?: string
    preventScriptHoist?: boolean
  }
  innerHTML?: { __html: string }
}) {
  const { attrs, children } = asset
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

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  if (isServer ?? useRouter().isServer) {
    if (attrs?.src && asset.preventScriptHoist) {
      // Keep the client entry after dehydration instead of letting React hoist it.
      return (
        <script
          {...attrs}
          onLoad={noopScriptHandler}
          suppressHydrationWarning
        />
      )
    }
  } else {
    const type = attrs?.type
    const dataScript =
      typeof type === 'string' &&
      type !== '' &&
      type !== 'text/javascript' &&
      type !== 'module'
    // Only inline data stays in the tree after hydration.
    const keepMarkup = dataScript && typeof children === 'string'
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const hydrated = useHydrated(!keepMarkup)
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    React.useEffect(
      () => (dataScript ? undefined : injectScript(attrs, children)),
      [attrs, children, dataScript],
    )
    if (hydrated && !keepMarkup) {
      return null
    }
  }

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

function injectScript(
  attrs: ScriptAttrs | undefined,
  children: string | undefined,
) {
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
  } else if (typeof children === 'string') {
    const typeAttr =
      typeof attrs?.type === 'string' ? attrs.type : 'text/javascript'
    const nonceAttr = typeof attrs?.nonce === 'string' ? attrs.nonce : undefined
    for (const el of document.scripts) {
      if (
        !el.hasAttribute('src') &&
        el.textContent === children &&
        (el.getAttribute('type') ?? 'text/javascript') === typeAttr &&
        (el.getAttribute('nonce') ?? undefined) === nonceAttr
      ) {
        return
      }
    }
  } else {
    return
  }

  const script = document.createElement('script')
  if (!attrs?.src) {
    script.textContent = children!
  }
  setScriptAttrs(script, attrs)
  document.head.appendChild(script)
  return () => script.remove()
}
