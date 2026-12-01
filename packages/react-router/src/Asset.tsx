'use client'

import * as React from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'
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

export function renderServerScript(
  attrs: ScriptAttrs | undefined,
  children: string | undefined,
  preventScriptHoist?: boolean,
  key?: React.Key,
  reuseAttrs?: boolean,
): React.ReactElement | null {
  if (process.env.NODE_ENV !== 'production') {
    warnScriptSrcAndChildren(attrs, children)
  }

  if (attrs?.src) {
    const props: Record<string, any> = reuseAttrs ? attrs : { ...attrs }
    if (preventScriptHoist) {
      // React hoists async src scripts into <head> during SSR unless they
      // have an event handler. TanStack Start's client entry must stay after
      // router dehydration.
      props.onLoad = noopScriptHandler
    }
    return jsx('script', props, key)
  }

  if (typeof children === 'string') {
    const props: Record<string, any> =
      reuseAttrs && attrs ? attrs : attrs ? { ...attrs } : {}
    props.dangerouslySetInnerHTML = { __html: children }
    return jsx('script', props, key)
  }

  return null
}

function renderServerAsset(
  asset: RouterManagedTag & {
    preventScriptHoist?: boolean
  },
  nonce: string | undefined,
  reuseAttrs?: boolean,
): React.ReactElement | null {
  const { attrs, children } = asset

  if (asset.tag === 'script') {
    return renderServerScript(
      attrs,
      children,
      asset.preventScriptHoist,
      undefined,
      reuseAttrs,
    )
  }

  const props: Record<string, any> =
    reuseAttrs && attrs ? attrs : attrs ? { ...attrs } : {}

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
      props.nonce = nonce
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
      props.nonce = nonce
      return jsx('style', props)
    default:
      return null
  }
}

/**
 * Internal helper used by `HeadContent` SSR. Expects freshly allocated tags
 * from `buildTagsFromMatches` so `attrs` can be passed to `jsx()` without cloning.
 */
export function renderServerAssets(
  assets: Array<RouterManagedTag>,
  nonce?: string,
): React.JSX.Element {
  const children = new Array<React.ReactElement | null>(assets.length)
  for (let i = 0; i < assets.length; i++) {
    children[i] = renderServerAsset(assets[i]!, nonce, true)
  }
  // jsxs marks static children so React skips per-element key validation/getters in dev.
  return jsxs(Fragment, { children })
}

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
      script.setAttribute(key, typeof value === 'boolean' ? '' : String(value))
    }
  }
}

export function Asset(
  asset: RouterManagedTag & {
    nonce?: string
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
    return renderServerAsset(asset, asset.nonce)
  }

  // --- Client rendering ---
  const { attrs, children, nonce } = asset
  // React 19 compares this object by reference before assigning innerHTML.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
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
      return <Script asset={asset} />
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

export function Script({
  asset,
}: {
  asset: {
    attrs?: ScriptAttrs
    children?: string
    preventScriptHoist?: boolean
  }
}) {
  const { attrs, children } = asset
  // --- Server rendering ---
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  if (isServer ?? useRouter().isServer) {
    return renderServerScript(attrs, children, asset.preventScriptHoist)
  }

  // --- Client rendering ---
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const hydrated = useHydrated()
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const innerHTML = React.useMemo(
    () => (children === undefined ? undefined : { __html: children }),
    [children],
  )
  const dataScript =
    typeof attrs?.type === 'string' &&
    attrs.type !== '' &&
    attrs.type !== 'text/javascript' &&
    attrs.type !== 'module'

  if (process.env.NODE_ENV !== 'production') {
    warnScriptSrcAndChildren(attrs, children)
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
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

  // Data scripts (e.g. application/ld+json) are rendered in the tree;
  // the useEffect intentionally skips them.
  if (dataScript && typeof children === 'string') {
    return (
      <script
        {...attrs}
        suppressHydrationWarning
        dangerouslySetInnerHTML={innerHTML}
      />
    )
  }

  // During hydration (before useEffect has fired), render the script element
  // to match the server-rendered HTML and avoid structural hydration mismatches.
  // After hydration, return null — the useEffect handles imperative injection.
  if (!hydrated) {
    if (attrs?.src) {
      return <script {...attrs} suppressHydrationWarning />
    }

    if (typeof children === 'string') {
      return (
        <script
          {...attrs}
          dangerouslySetInnerHTML={innerHTML}
          suppressHydrationWarning
        />
      )
    }
  }

  return null
}
