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

export function useHeadElements(tags: Array<RouterManagedTag>) {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce
  const render = () =>
    tags.map((tag) => {
      const key = `tsr-meta-${JSON.stringify(tag)}`
      if (tag.tag === 'script' && !tag.attrs?.src) {
        return (
          <Script key={key} attrs={tag.attrs} inlineHead>
            {tag.children}
          </Script>
        )
      }
      return <Asset {...tag} key={key} nonce={nonce} />
    })
  if (isServer ?? router.isServer) {
    return render()
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks -- client only
  return React.useMemo(render, [tags, nonce])
}

function Script({
  attrs,
  children,
  preventScriptHoist,
  inlineHead,
}: {
  attrs?: ScriptAttrs
  children?: string
  preventScriptHoist?: boolean
  inlineHead?: boolean
}) {
  const router = useRouter()
  const hydrated = useHydrated()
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

  // Only HeadContent keys the entire inline declaration. Its ref stays stable
  // across renders and remembers the node if React reconnects the effect.
  const node =
    !(isServer ?? router.isServer) && inlineHead && !dataScript
      ? // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed for this key
        React.useRef<HTMLScriptElement | null | undefined>(undefined)
      : undefined
  const effectAttrs = node ?? attrs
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
      let script = node?.current
      if (script === null) {
        return
      }
      // HeadContent already deduplicated declarations. Only hydration needs
      // to find a server node; another mounted script may have identical text.
      if (!node || !hydrated) {
        const typeAttr =
          typeof attrs?.type === 'string' ? attrs.type : 'text/javascript'
        const nonceAttr =
          typeof attrs?.nonce === 'string' ? attrs.nonce : undefined
        const text = node ? children.replace(/\r\n?/g, '\n') : children
        for (const el of document.scripts) {
          if (
            !el.hasAttribute('src') &&
            el.text === text &&
            (el.getAttribute('type') ?? 'text/javascript') === typeAttr &&
            (node
              ? el.nonce === (nonceAttr ?? '') &&
                el.hasAttribute('nomodule') === !!attrs?.noModule
              : (el.getAttribute('nonce') ?? undefined) === nonceAttr)
          ) {
            if (node) {
              node.current = null
            }
            return
          }
        }
      }
      if (script === undefined) {
        script = document.createElement('script')
        script.textContent = children
        setScriptAttrs(script, attrs)
        if (node) {
          node.current = script
        }
      }
      document.head.appendChild(script)
      return () => script.remove()
    }

    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effectAttrs follows the declaration lifetime
  }, [effectAttrs, children, dataScript])

  // --- Server rendering ---
  if (isServer ?? router.isServer) {
    if (attrs?.src) {
      if (!preventScriptHoist) {
        return <script {...attrs} suppressHydrationWarning />
      }

      return (
        <script
          {...attrs}
          // React hoists async src scripts into <head> during SSR unless they
          // have an event handler. Start's client entry must stay after router
          // dehydration.
          onLoad={noopScriptHandler}
          suppressHydrationWarning
        />
      )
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

    return null
  }

  // --- Client rendering ---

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
