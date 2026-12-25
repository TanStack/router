import {
  isPromise,
  resolveManifestAssetLink,
  rootRouteId,
} from '@tanstack/router-core'

import type {
  AssetCrossOrigin,
  Awaitable,
  ManifestAssetLink,
  ManifestCssLink,
  ServerManifest,
  ServerManifestInlineCss,
} from '@tanstack/router-core'

export type { AssetCrossOrigin }

export type TransformAssetsContext =
  | {
      url: string
      kind: 'script'
    }
  | {
      url: string
      kind: 'stylesheet'
    }
  | {
      url: string
      kind: 'css-url'
      stylesheetHref: string
    }

export type TransformAssetKind = TransformAssetsContext['kind']

type TransformAssetsShorthandCrossOriginKind = Exclude<
  TransformAssetKind,
  'css-url'
>

export type TransformAssetResult =
  | string
  | {
      href: string
      crossOrigin?: AssetCrossOrigin
    }

export type TransformAssetsFn = (
  context: TransformAssetsContext,
) => Awaitable<TransformAssetResult>

export type CreateTransformAssetsContext =
  | {
      /** True when the server is computing the cached manifest during startup warmup. */
      warmup: true
    }
  | {
      /**
       * The current Request.
       *
       * Only available during request handling (i.e. when `warmup: false`).
       */
      request: Request
      /** False when transforming URLs as part of request handling. */
      warmup: false
    }

export type CreateTransformAssetsFn = (
  ctx: CreateTransformAssetsContext,
) => Awaitable<TransformAssetsFn>

type TransformAssetsOptionsBase = {
  /**
   * Whether to cache the transformed manifest after the first request.
   *
   * When `true` (default), the transform runs once on the first request and
   * the resulting manifest is reused for all subsequent requests in production.
   *
   * Set to `false` for per-request transforms (e.g. geo-routing to different
   * CDNs based on request headers).
   *
   * @default true
   */
  cache?: boolean

  /**
   * When `true`, warms up the cached transformed manifest in the background when
   * the server starts (production only).
   *
   * This can reduce latency for the first request when `cache` is `true`.
   * Has no effect when `cache: false` (per-request transforms) or in dev mode.
   *
   * @default false
   */
  warmup?: boolean
}

export type TransformAssetsOptions =
  | (TransformAssetsOptionsBase & {
      transform: string | TransformAssetsFn
      createTransform?: never
    })
  | (TransformAssetsOptionsBase & {
      createTransform: CreateTransformAssetsFn
      transform?: never
    })

/**
 * Per-kind crossOrigin configuration for the object shorthand.
 *
 * Accepts either a single value applied to all asset kinds, or a per-kind
 * record (matching `HeadContent`'s `assetCrossOrigin` shape):
 *
 * ```ts
 * // All assets get the same value
 * crossOrigin: 'anonymous'
 *
 * // Different values per kind
 * crossOrigin: { script: 'anonymous', stylesheet: 'use-credentials' }
 * ```
 */
export type TransformAssetsCrossOriginConfig =
  | AssetCrossOrigin
  | Partial<Record<TransformAssetsShorthandCrossOriginKind, AssetCrossOrigin>>

/**
 * Object shorthand for `transformAssets`. Combines a URL prefix with optional
 * per-asset `crossOrigin` without needing a callback:
 *
 * ```ts
 * transformAssets: {
 *   prefix: 'https://cdn.example.com',
 *   crossOrigin: 'anonymous',
 * }
 * ```
 */
export interface TransformAssetsObjectShorthand {
  /** URL prefix prepended to every asset URL. */
  prefix: string
  /**
   * Optional crossOrigin attribute applied to transformed script and stylesheet assets.
   *
   * Accepts a single value or a per-kind record.
   */
  crossOrigin?: TransformAssetsCrossOriginConfig
}

export type TransformAssets =
  | string
  | TransformAssetsFn
  | TransformAssetsObjectShorthand
  | TransformAssetsOptions

export type ResolvedTransformAssetsConfig =
  | {
      type: 'transform'
      transformFn: TransformAssetsFn
      cache: boolean
    }
  | {
      type: 'createTransform'
      createTransform: CreateTransformAssetsFn
      cache: boolean
    }

function normalizeTransformAssetResult(
  result: TransformAssetResult,
): Exclude<TransformAssetResult, string> {
  if (typeof result === 'string') {
    return { href: result }
  }

  return result
}

function escapeCssString(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\a ')
    .replace(/\r/g, '\\d ')
    .replace(/\f/g, '\\c ')
}

type CssStep = (
  previous?: TransformAssetResult,
) => Awaitable<TransformAssetResult> | null

async function resumeCss(next: CssStep, value: Promise<TransformAssetResult>) {
  let result = next(await value)
  while (result !== null) {
    result = next(isPromise(result) ? await result : result)
  }
}

function transformInlineCss(
  { styles, templates }: ServerManifestInlineCss,
  transformFn: TransformAssetsFn,
) {
  const sheets: Array<{ next: CssStep; previous?: TransformAssetResult }> = []
  let pending: Array<Promise<void>> | undefined
  for (const stylesheetHref of Object.keys(styles)) {
    const template = templates?.[stylesheetHref]
    if (!template) {
      continue
    }
    const { strings, urls } = template
    let css = strings[0]!
    let index = 0
    sheets.push({
      next(previous) {
        if (index > 0) {
          css +=
            escapeCssString(normalizeTransformAssetResult(previous!).href) +
            strings[index]!
        } else if (strings.length !== urls.length + 1) {
          throw new Error(
            `TanStack Start inlineCss template for ${stylesheetHref} is invalid`,
          )
        }
        if (index === urls.length) {
          styles[stylesheetHref] = css
          return null
        }
        return transformFn({
          kind: 'css-url',
          url: urls[index++]!,
          stylesheetHref,
        })
      },
    })
  }

  // One URL per sheet per round. A pending sheet resumes independently.
  while (sheets.length) {
    let active = 0
    for (const sheet of sheets) {
      try {
        const value = sheet.next(sheet.previous)
        if (isPromise(value)) {
          ;(pending ??= []).push(resumeCss(sheet.next, value))
        } else if (value !== null) {
          sheet.previous = value
          sheets[active++] = sheet
        }
      } catch (error) {
        ;(pending ??= []).push(Promise.reject(error))
      }
    }
    sheets.length = active
  }
  return pending
}

function resolveTransformAssetsCrossOrigin(
  config: TransformAssetsCrossOriginConfig | undefined,
  kind: TransformAssetsShorthandCrossOriginKind,
): AssetCrossOrigin | undefined {
  if (!config) return undefined
  if (typeof config === 'string') return config

  return config[kind]
}

function isObjectShorthand(
  transform: TransformAssetsObjectShorthand | TransformAssetsOptions,
): transform is TransformAssetsObjectShorthand {
  return 'prefix' in transform
}

export function resolveTransformAssetsConfig(
  transform: TransformAssets,
): ResolvedTransformAssetsConfig {
  if (typeof transform === 'string') {
    const prefix = transform
    return {
      type: 'transform',
      transformFn: ({ url }) => ({ href: `${prefix}${url}` }),
      cache: true,
    }
  }

  if (typeof transform === 'function') {
    return {
      type: 'transform',
      transformFn: transform,
      cache: true,
    }
  }

  // Object shorthand: { prefix, crossOrigin? }
  if (isObjectShorthand(transform)) {
    const { prefix, crossOrigin } = transform

    return {
      type: 'transform',
      transformFn: ({ url, kind }) => {
        const href = `${prefix}${url}`

        if (kind === 'css-url') {
          return { href }
        }

        const co = resolveTransformAssetsCrossOrigin(crossOrigin, kind)
        return co ? { href, crossOrigin: co } : { href }
      },
      cache: true,
    }
  }

  if ('createTransform' in transform && transform.createTransform) {
    return {
      type: 'createTransform',
      createTransform: transform.createTransform,
      cache: transform.cache !== false,
    }
  }

  const transformFn =
    typeof transform.transform === 'string'
      ? ((({ url }: TransformAssetsContext) => ({
          href: `${transform.transform}${url}`,
        })) as TransformAssetsFn)
      : transform.transform

  return {
    type: 'transform',
    transformFn,
    cache: transform.cache !== false,
  }
}

type AssignableManifestLink = ManifestAssetLink | ManifestCssLink

const linkGroups = ['preloads', 'css'] as const

function assignManifestLink(
  link: AssignableManifestLink,
  next: TransformAssetResult,
): AssignableManifestLink {
  const { href, crossOrigin } = normalizeTransformAssetResult(next)
  if (typeof link === 'string') {
    return crossOrigin ? { href, crossOrigin } : href
  }

  const nextLink: Exclude<ManifestCssLink, string> = {
    ...link,
    href,
  }

  if (crossOrigin) {
    nextLink.crossOrigin = crossOrigin
  } else {
    delete nextLink.crossOrigin
  }

  return nextLink
}

export async function transformManifestAssets(
  source: ServerManifest,
  transformFn: TransformAssetsFn,
  _opts?: {
    clone?: boolean
    inlineCss?: boolean
  },
): Promise<ServerManifest> {
  if (_opts?.inlineCss === false && source.inlineCss) {
    source = { ...source }
    delete source.inlineCss
  }
  const manifest = structuredClone(source)
  const transform = (context: TransformAssetsContext) => {
    const value = transformFn(context)
    return isPromise(value) ? Promise.resolve(value) : value
  }
  const scriptTransforms = new Map<string, Awaitable<TransformAssetResult>>()
  const transformScript = (url: string) => {
    const cached = scriptTransforms.get(url)
    if (cached !== undefined) {
      return cached
    }

    const value = transform({ url, kind: 'script' })
    scriptTransforms.set(url, value)
    return value
  }

  const assignScript = (
    link: ManifestAssetLink,
    value: TransformAssetResult,
  ) => {
    const assigned = assignManifestLink(link, value)
    // Reuse the URL and CORS value we emitted, not a mutable callback result.
    if (typeof value !== 'string') {
      scriptTransforms.set(resolveManifestAssetLink(link).href, assigned)
    }
    return assigned
  }

  if (manifest.inlineCss?.templates) {
    const pending = transformInlineCss(manifest.inlineCss, transform)
    if (pending) {
      await Promise.all(pending)
    }
  }

  for (const route of Object.values(manifest.routes)) {
    for (const group of linkGroups) {
      const links = route[group]
      if (!links?.length || (group === 'css' && manifest.inlineCss)) {
        continue
      }
      const assign = group === 'preloads' ? assignScript : assignManifestLink
      const results = new Array<TransformAssetResult>(links.length)
      let pending: Array<Promise<void>> | undefined
      for (let i = 0; i < links.length; i++) {
        try {
          const link = links[i]!
          const url = resolveManifestAssetLink(link).href
          const value =
            group === 'preloads'
              ? transformScript(url)
              : transform({ url, kind: 'stylesheet' })
          if (isPromise(value)) {
            ;(pending ??= []).push(
              value.then((result) => {
                results[i] = assign(link, result)
              }),
            )
          } else {
            results[i] = value
          }
        } catch (error) {
          // A throw must not prevent later siblings from starting.
          ;(pending ??= []).push(Promise.reject(error))
        }
      }
      // Callbacks may reuse a result object. Read it after sibling dispatch,
      // before unrelated async work can mutate it. forEach skips pending slots.
      results.forEach((value, index) => {
        try {
          results[index] = assign(links[index]!, value)
        } catch (error) {
          ;(pending ??= []).push(Promise.reject(error))
        }
      })
      if (pending) {
        await Promise.all(pending)
      }
      route[group] = results
    }

    if (route.scripts?.length) {
      for (const script of route.scripts) {
        const src = script.attrs?.src
        if (typeof src !== 'string') {
          continue
        }

        const value = transformScript(src)
        const result = normalizeTransformAssetResult(
          assignScript(src, isPromise(value) ? await value : value),
        )

        script.attrs = {
          ...script.attrs,
          src: result.href,
        }
        if (result.crossOrigin) {
          script.attrs.crossOrigin = result.crossOrigin
        } else {
          delete script.attrs.crossOrigin
        }
      }
    }
  }

  if (manifest.clientEntry) {
    const value = transformScript(manifest.clientEntry)
    const { href, crossOrigin } = normalizeTransformAssetResult(
      isPromise(value) ? await value : value,
    )
    if (crossOrigin === 'use-credentials') {
      // Firefox and WebKit would import the entry without credentials.
      delete manifest.clientEntry
      const root = (manifest.routes[rootRouteId] ??= {})
      root.scripts = [
        ...(root.scripts ?? []),
        { attrs: { type: 'module', async: true, src: href, crossOrigin } },
      ]
    } else {
      manifest.clientEntry = href
    }
  }

  return manifest
}

/**
 * Builds a final ServerManifest without URL transforms. Used when no
 * transformAssets option is provided.
 *
 * Returns a new manifest object so the cached base manifest is never mutated.
 */
export function buildManifest(
  source: ServerManifest,
  opts?: { inlineCss?: boolean },
): ServerManifest {
  const manifest: ServerManifest = {
    ...(source.scriptFormat ? { scriptFormat: source.scriptFormat } : {}),
    ...(source.clientEntry ? { clientEntry: source.clientEntry } : {}),
    ...(opts?.inlineCss !== false && source.inlineCss
      ? { inlineCss: structuredClone(source.inlineCss) }
      : {}),
    routes: {
      ...source.routes,
    },
  }

  return manifest
}
