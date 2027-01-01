import { _getAssetMatches } from './failure-placement'
import {
  getAssetCrossOrigin,
  getScriptPreloadAttrs,
  resolveManifestCssLink,
} from './manifest'
import { escapeHtml } from './utils'
import type { AnyRouteMatch } from './Matches'
import type {
  AssetCrossOriginConfig,
  Manifest,
  RouterManagedLinkTag,
  RouterManagedStyleTag,
  RouterManagedTag,
} from './manifest'

type Tags = Array<RouterManagedTag>

/**
 * Adds the tags for a list of a match. The value of a condition can take the
 * place of the list or of an item.
 */
export function addMatchTags(
  tags: Tags,
  tag: 'link' | 'style' | 'script',
  items: any,
  nonce: string | undefined,
): void {
  for (const item of items || []) {
    if (item) {
      const { children, ...attrs } = item
      attrs.nonce ??= nonce
      tags.push({ tag, attrs, children })
    }
  }
}

/** Equal tags are only rendered once. */
function unique(tags: Tags): Tags {
  if (!tags[1]) {
    return tags
  }
  const seen = new Set<string>()
  return tags.filter((tag) => seen.size < seen.add(JSON.stringify(tag)).size)
}

/** What the matches on the page put into the document head. */
export function getHeadTags(
  matches: Array<AnyRouteMatch>,
  manifest: Manifest | undefined,
  nonce: string | undefined,
  assetCrossOrigin: AssetCrossOriginConfig | undefined,
): Tags {
  const nonceMeta: Tags = nonce
    ? [
        {
          tag: 'meta',
          attrs: {
            property: 'csp-nonce',
            content: nonce,
            // Read by the bundler's runtime when it loads the CSS of a lazy chunk.
            nonce,
          },
        },
      ]
    : []
  let title: Tags = []
  const metaByKey = new Map<string | undefined, RouterManagedTag>()
  const preloads: Tags = []
  const links: Tags = []
  const manifestStyles: Tags = []
  const styles: Tags = []
  const scripts: Tags = []
  for (const match of _getAssetMatches(matches)) {
    for (const item of (match.meta || []) as Array<any>) {
      if (item?.title) {
        title = [{ tag: 'title', children: item.title }]
      } else if (item && 'script:ld+json' in item) {
        try {
          const children = escapeHtml(JSON.stringify(item['script:ld+json']))
          metaByKey.set(children, {
            tag: 'script',
            attrs: { type: 'application/ld+json' },
            children,
          })
        } catch {
          // Skip invalid JSON-LD objects
        }
      } else if (item) {
        // The last one of a name counts, at the place where it is.
        const name = item.name ?? item.property
        metaByKey.delete(name)
        metaByKey.set(name || JSON.stringify(item), {
          tag: 'meta',
          attrs: { ...item, nonce },
        })
      }
    }

    addMatchTags(links, 'link', match.links, nonce)
    addMatchTags(styles, 'style', match.styles, nonce)
    addMatchTags(scripts, 'script', match.headScripts, nonce)

    const route = manifest?.routes[match.routeId]
    for (const link of route?.preloads ?? []) {
      preloads.push({
        tag: 'link',
        attrs: {
          ...getScriptPreloadAttrs(manifest, link, assetCrossOrigin),
          nonce,
        },
      })
    }
    for (const link of route?.css ?? []) {
      const attrs = resolveManifestCssLink(link)
      manifestStyles.push({
        tag: 'link',
        attrs: {
          rel: 'stylesheet',
          ...attrs,
          crossOrigin:
            getAssetCrossOrigin(assetCrossOrigin, 'stylesheet') ??
            attrs.crossOrigin,
          nonce,
        },
        // The code of a page loads its styles only once.
        permanent: true,
      })
    }
  }
  if (manifest?.inlineStyle) {
    manifestStyles.push({
      ...manifest.inlineStyle,
      tag: 'style',
      attrs: { ...manifest.inlineStyle.attrs, nonce },
      inlineCss: true,
    })
  }

  return [
    ...nonceMeta,
    ...title,
    ...metaByKey.values(),
    ...preloads,
    ...unique(links),
    ...manifestStyles,
    ...unique(styles),
    ...unique(scripts),
  ]
}

/** Whether the browser does not run a script of this type. */
export function isDataScript(type: unknown): boolean {
  return !!type && type !== 'module' && type !== 'text/javascript'
}

const isExecutable = ({ tag, attrs }: RouterManagedTag) =>
  tag === 'script' && !isDataScript(attrs?.type)

/** Calls `set` with the attributes of a tag as HTML knows them. */
function eachAttribute(
  attrs: Record<string, any> | undefined,
  set: (name: string, value: any) => void,
) {
  for (const name in attrs) {
    let value = attrs[name]
    if (typeof value === 'boolean' && !name.includes('-')) {
      // `data-*` and `aria-*` say "true" or "false".
      value = value ? '' : undefined
    }
    if (
      value != null &&
      typeof value !== 'function' &&
      name !== 'suppressHydrationWarning'
    ) {
      set(name === 'httpEquiv' ? 'http-equiv' : name, value)
    }
  }
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '"': '&quot;',
  // The browser would read it as part of a line break.
  '\r': '&#13;',
}

const escapeEntities = (text: unknown) =>
  String(text).replace(/[&<"\r]/g, (char) => entities[char]!)

/** HTML knows only one kind of line break in the content of an element. */
const normalizeLineBreaks = (text: unknown) =>
  String(text).replace(/\r\n?/g, '\n')

/** The attribute with the hash of the tag that the server has rendered. */
const hashAttribute = 'data-tsr-tag'

function getHash(key: string): string {
  let hash = 0
  for (let index = 0; index < key.length; index++) {
    hash = (Math.imul(hash, 31) + key.charCodeAt(index)) | 0
  }
  return '' + hash
}

/**
 * The HTML of tags, for the server. With `scripts`, only that of the scripts
 * that the browser runs or, if it is `false`, of all the others.
 */
export function renderTags(tags: Tags, scripts?: boolean): string {
  let html = ''
  for (const item of tags) {
    const { tag, attrs, children } = item
    const executable = isExecutable(item)
    if (scripts === !executable) {
      continue
    }
    html += `<${tag}`
    if (!executable && !(item as RouterManagedStyleTag).inlineCss) {
      html += ` ${hashAttribute}="${getHash(JSON.stringify(item))}"`
    }
    eachAttribute(attrs, (name, value) => {
      // A name must not be able to end the tag.
      if (!/[\s"'<>/=]/.test(name)) {
        html += ` ${name}="${escapeEntities(value)}"`
      }
    })
    html += '>'
    if (tag === 'title') {
      html += escapeEntities(normalizeLineBreaks(children)) + '</title>'
    } else if (tag === 'style' || tag === 'script') {
      html += `${attrs?.src ? '' : (children ?? '')}</${tag}>`
    }
  }
  return html
}

function createElement({ tag, attrs, children }: RouterManagedTag) {
  const element = document.createElement(tag)
  eachAttribute(attrs, (name, value) => element.setAttribute(name, value))
  if (children) {
    // A page that enforces Trusted Types throws when a script gets its content
    // through a property.
    element.append(normalizeLineBreaks(children))
  }
  return element
}

/** Adds the listeners of a tag to its element: `onLoad`, `onError`. */
function listen(element: Element, attrs: Record<string, any> | undefined) {
  for (const name in attrs) {
    if (typeof attrs[name] === 'function') {
      element.addEventListener(
        name.replace(/^on:?/, '').toLowerCase(),
        attrs[name],
      )
    }
  }
}

/**
 * Runs a script in the browser unless the document already has it. Returns a
 * function that removes the element, but not one that belongs to the document.
 * With `hydrate`, the scripts of the document are those of the page.
 *
 * The type of an existing script does not count: tools that ask visitors for
 * their consent change it, so that the script does not run.
 */
export function injectScript(
  attrs: Record<string, any> = {},
  children: string | undefined,
  hydrate?: boolean,
): (() => void) | undefined {
  const { src } = attrs
  if (!src && typeof children !== 'string') {
    return
  }
  // An anchor resolves a relative URL and keeps an invalid one. Trusted Types
  // do not allow to create a script with a URL only to compare it.
  const link = document.createElement('a')
  link.href = src
  let script = [...document.scripts].find((other) =>
    src
      ? other.src === link.href
      : !other.hasAttribute('src') &&
        other.text === normalizeLineBreaks(children),
  )
  if (!script) {
    script = createElement({
      tag: 'script',
      attrs,
      children: src ? undefined : children,
    }) as HTMLScriptElement
    document.head.append(script)
  } else if (!hydrate) {
    return
  }
  listen(script, attrs)
  return () => script.remove()
}

/** An element of the document with the number of updaters that use it. */
type SharedElement = Element & { _users?: number }

/** The elements of the updaters by the JSON of their tags. */
const elements = new Map<string, SharedElement>()

/**
 * Adds a tag to the document or takes over the element that another updater has
 * added for it, or the server: `served` are the elements of a document that
 * hydrates. Returns a function that gives it up. With `keepStyles`, a stylesheet
 * of the server stays in the document.
 */
function insertTag(
  tag: RouterManagedTag,
  key: string,
  served: Array<SharedElement>,
) {
  let element = elements.get(key)
  // Something else can have removed the element from the document.
  if (!element?.isConnected) {
    const hash = served[0] && getHash(key)
    element =
      served.find((other) => other.getAttribute(hashAttribute) === hash) ||
      createElement(tag)
  }
  if (tag.tag === 'title') {
    // Only the first title counts.
    document.head.prepend(element)
  } else if (!element.isConnected) {
    document.head.append(element)
  }
  listen(element, tag.attrs)
  elements.set(key, element)
  element._users = (element._users || 0) + 1
  return (keepStyles?: boolean) => {
    const stays =
      (tag as RouterManagedLinkTag).permanent ||
      (keepStyles && (tag.tag === 'style' || tag.attrs?.rel === 'stylesheet'))
    if (!--element._users! && !(stays && element.hasAttribute(hashAttribute))) {
      elements.delete(key)
      element.remove()
    }
  }
}

/**
 * Keeps the tags of the current page in the document of the browser: either the
 * scripts that the browser runs or all the others. The returned function takes
 * the tags of a page, removes those that are gone and adds the new ones.
 *
 * With `head`, the updater is responsible for everything that the server has
 * rendered: its first tags replace what no updater uses. Without tags, when its
 * component is gone, it leaves the stylesheets of the server to the next one, so
 * that an error view that replaces the document keeps them.
 */
export function createTagUpdater(
  scripts: boolean,
  hydrate: boolean,
  head?: boolean,
): (tags?: Tags) => void {
  const removers = new Map<
    string,
    ((keepStyles?: boolean) => void) | undefined
  >()
  return (tags) => {
    const wanted = new Map<string, RouterManagedTag>()
    for (const tag of tags ?? []) {
      if (
        isExecutable(tag) === scripts &&
        // The content of a style for all pages only comes with the document.
        (tag.tag !== 'style' || tag.children)
      ) {
        wanted.set(JSON.stringify(tag), tag)
      }
    }
    const served =
      hydrate && !scripts && (head || wanted.size)
        ? [...document.querySelectorAll<SharedElement>(`[${hashAttribute}]`)]
        : []
    // First, because a script of which the document has a copy does not run.
    for (const [key, remove] of removers) {
      if (!wanted.has(key)) {
        remove?.(head && !tags)
        removers.delete(key)
      }
    }
    for (const [key, tag] of wanted) {
      if (!removers.has(key)) {
        removers.set(
          key,
          scripts
            ? injectScript(tag.attrs, tag.children, hydrate)
            : insertTag(tag, key, served),
        )
      }
    }
    if (head) {
      // The browser can have other values, for example the theme of the visitor.
      for (const element of served) {
        if (!element._users) {
          element.remove()
        }
      }
    }
    hydrate = false
  }
}
