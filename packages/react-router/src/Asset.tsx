'use client'

import * as React from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'
import { _injectScript, _isDataScript } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { useHydrated } from './ClientOnly'
import type { RouterManagedTag } from '@tanstack/router-core'

const INLINE_CSS_HYDRATION_ATTR = 'data-tsr-inline-css'

export interface ScriptAttrs {
  [key: string]: string | boolean | undefined
  src?: string
  suppressHydrationWarning?: boolean
}

const noopScriptHandler = () => {}

function warnScriptSrcAndChildren(
  attrs: ScriptAttrs | undefined,
  children: string | undefined,
) {
  if (attrs?.src && typeof children === 'string' && children.trim().length) {
    console.warn(
      '[TanStack Router] <Script> received both `src` and `children`. The `children` content will be ignored. Remove `children` or remove `src`.',
    )
  }
}

function renderServerAsset(
  asset: RouterManagedTag & {
    preventScriptHoist?: boolean
  },
  props: NonNullable<RouterManagedTag['attrs']> = asset.attrs ?? {},
): React.ReactElement | null {
  const { children } = asset
  switch (asset.tag) {
    case 'title':
      props.children = children
      return jsx('title', props)
    case 'meta':
      return jsx('meta', props)
    case 'link':
      if (props.precedence == null && props.rel === 'stylesheet') {
        props.precedence = 'default'
      }
      return jsx('link', props)
    case 'style':
      if (
        asset.inlineCss &&
        (process.env.TSS_INLINE_CSS_ENABLED === 'true' ||
          (process.env.TSS_INLINE_CSS_ENABLED === undefined && isServer))
      ) {
        props[INLINE_CSS_HYDRATION_ATTR] = ''
        props.dangerouslySetInnerHTML = { __html: children ?? '' }
      } else {
        props.dangerouslySetInnerHTML =
          children === undefined ? undefined : { __html: children }
      }
      return jsx('style', props)
    case 'script':
      if (process.env.NODE_ENV !== 'production') {
        warnScriptSrcAndChildren(props, children)
      }
      if (props.src) {
        if (asset.preventScriptHoist) {
          // Keep TanStack Start's async entry after router dehydration.
          props.onLoad = noopScriptHandler
        }
        return jsx('script', props)
      }
      return typeof children === 'string' ? (
        <script {...props} dangerouslySetInnerHTML={{ __html: children }} />
      ) : null
    default:
      return null
  }
}

export function renderServerAssets(assets: Array<RouterManagedTag>) {
  const children = assets.map((asset) => renderServerAsset(asset))
  // This server-only list is never reconciled, so it needs no per-tag keys.
  return jsxs(Fragment, { children })
}

/** React compares this object by reference before it writes the content. */
function useInnerHTML(html: string | undefined) {
  return React.useMemo(
    () => (html === undefined ? undefined : { __html: html }),
    [html],
  )
}

export function Asset(
  asset: RouterManagedTag & {
    preventScriptHoist?: boolean
  },
): React.ReactElement | null {
  // --- Server rendering ---
  if (
    isServer ??
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    useRouter({ warn: false })?.isServer ??
    typeof document === 'undefined'
  ) {
    // React can freeze props in development. Only generated tags own their attrs.
    return renderServerAsset(asset, { ...asset.attrs })
  }

  // --- Client rendering ---
  const { tag, attrs, children } = asset
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const innerHTML = useInnerHTML(children)
  if (tag === 'script') {
    return <Script asset={asset} />
  }
  if (tag === 'style') {
    return asset.inlineCss &&
      (process.env.TSS_INLINE_CSS_ENABLED === 'true' ||
        (process.env.TSS_INLINE_CSS_ENABLED === undefined && isServer)) ? (
      <InlineCssStyle attrs={attrs}>{children}</InlineCssStyle>
    ) : (
      <style {...attrs} dangerouslySetInnerHTML={innerHTML} />
    )
  }
  return jsx(tag, {
    ...attrs,
    // Only links have a `rel`.
    precedence:
      attrs?.precedence ??
      (attrs?.rel === 'stylesheet' ? 'default' : undefined),
    children,
    suppressHydrationWarning: true,
  })
}

function InlineCssStyle({
  attrs,
  children,
}: {
  attrs?: Record<string, any>
  children?: string
}) {
  // The manifest of the browser has no content for it, but the document has.
  const [hydratedCss] = React.useState(
    () =>
      document.querySelector(`style[${INLINE_CSS_HYDRATION_ATTR}]`)
        ?.textContent,
  )
  return (
    <style
      {...attrs}
      {...{ [INLINE_CSS_HYDRATION_ATTR]: '' }}
      dangerouslySetInnerHTML={useInnerHTML(children ?? hydratedCss ?? '')}
      suppressHydrationWarning
    />
  )
}

export function Script({
  asset: { attrs, children },
}: {
  asset: {
    attrs?: ScriptAttrs
    children?: string
  }
}) {
  const isData = _isDataScript(attrs?.type)
  // A data script looks the same during and after hydration.
  const hydrated = useHydrated(!isData)
  const innerHTML = useInnerHTML(children)

  if (process.env.NODE_ENV !== 'production') {
    warnScriptSrcAndChildren(attrs, children)
  }

  React.useEffect(
    () => (isData ? undefined : _injectScript(attrs, children)),
    // The attributes are a new object whenever another tag has changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify([attrs, children])],
  )

  // React renders data scripts (e.g. application/ld+json). The others are run by
  // the effect and only rendered during hydration, to match the server's HTML.
  return (isData || !hydrated) &&
    (attrs?.src || typeof children === 'string') ? (
    <script
      {...attrs}
      dangerouslySetInnerHTML={attrs?.src ? undefined : innerHTML}
      suppressHydrationWarning
    />
  ) : null
}
