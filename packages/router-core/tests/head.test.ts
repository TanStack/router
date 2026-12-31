import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTagUpdater, getHeadTags, renderTags } from '../src/head'
import type { AnyRouteMatch, RouterManagedTag } from '../src'

const head = () => [...document.head.children]

const parse = (html: string) => {
  document.head.innerHTML = html
  return head()
}

const withoutHashes = (html: string) =>
  html.replace(/ data-tsr-tag="-?\d+"/g, '')

const headHtml = () => withoutHashes(document.head.innerHTML)

/** Like a page with "require-trusted-types-for 'script'". */
function enforceTrustedTypes() {
  const guard = (target: any, name: string, isGuarded: (arg: any) => boolean) =>
    function (this: Element, ...args: Array<any>) {
      if (this instanceof HTMLScriptElement && isGuarded(args[0])) {
        throw new TypeError(`${name} requires a trusted type`)
      }
      return target.apply(this, args)
    }
  const { setAttribute } = Element.prototype
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(
    guard(setAttribute, 'setAttribute', (name) => name === 'src'),
  )
  const { set } = Object.getOwnPropertyDescriptor(
    Node.prototype,
    'textContent',
  )!
  vi.spyOn(Node.prototype, 'textContent', 'set').mockImplementation(
    guard(set, 'textContent', () => true),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

describe('getHeadTags', () => {
  const getTags = (...matches: Array<Record<string, any>>) =>
    getHeadTags(
      matches.map(
        (match, index) =>
          ({ status: 'success', index, ...match }) as unknown as AnyRouteMatch,
      ),
      undefined,
      undefined,
      undefined,
    )

  it('takes a condition in the place of a list or an item', () => {
    expect(
      getTags(
        { meta: false, links: false, styles: '', headScripts: 0 },
        {
          meta: [false, { name: 'a', content: 'b' }],
          links: [null, { rel: 'icon', href: '/icon' }],
        },
      ),
    ).toEqual([
      { tag: 'meta', attrs: { name: 'a', content: 'b' } },
      { tag: 'link', attrs: { rel: 'icon', href: '/icon' } },
    ])
  })

  it('keeps the first one of equal tags', () => {
    const onLoad = () => {}
    const tags = getTags(
      { links: [{ href: '/a', onLoad }, { href: '/b' }] },
      { links: [{ href: '/c' }, { href: '/a' }] },
    )
    expect(tags.map(({ attrs }) => attrs!.href)).toEqual(['/a', '/b', '/c'])
    expect(tags[0]!.attrs!.onLoad).toBe(onLoad)
  })

  it('has a fixed order, and only tags without a nonce get that of the router', () => {
    const tags = getHeadTags(
      [
        {
          routeId: '/a',
          status: 'success',
          headScripts: [{ src: '/script.js' }],
          styles: [{ children: 'style{}', nonce: 'own' }],
          links: [
            { rel: 'stylesheet', href: '/link.css', nonce: 'own' },
            { rel: 'icon', href: '/icon.svg' },
          ],
          meta: [{ name: 'meta' }, { title: 'title' }],
        } as unknown as AnyRouteMatch,
      ],
      {
        inlineStyle: { children: 'inline{}' },
        routes: { '/a': { css: ['/route.css'], preloads: ['/preload.js'] } },
      },
      'router',
      undefined,
    )
    expect(
      tags.map(({ tag, attrs, children }) => [
        tag,
        attrs?.name ?? attrs?.property ?? attrs?.href ?? attrs?.src ?? children,
        attrs?.nonce,
      ]),
    ).toEqual([
      ['meta', 'csp-nonce', 'router'],
      ['title', 'title', undefined],
      ['meta', 'meta', 'router'],
      ['link', '/preload.js', 'router'],
      ['link', '/link.css', 'own'],
      ['link', '/icon.svg', 'router'],
      ['link', '/route.css', 'router'],
      ['style', 'inline{}', 'router'],
      ['style', 'style{}', 'own'],
      ['script', '/script.js', 'router'],
    ])
  })
})

describe('renderTags', () => {
  it('escapes attributes and titles but no code', () => {
    expect(
      withoutHashes(
        renderTags([
          { tag: 'title', children: 'a <b> & "c"' },
          { tag: 'meta', attrs: { name: 'x', content: 'a "b" & <c>' } },
          { tag: 'style', children: 'a > b { content: "&" }' },
          { tag: 'script', attrs: { src: '/a.js' }, children: 'ignored()' },
          { tag: 'script', children: 'if (a && b < c) d("e")' },
        ]),
      ),
    ).toBe(
      '<title>a &lt;b> &amp; &quot;c&quot;</title>' +
        '<meta name="x" content="a &quot;b&quot; &amp; &lt;c>">' +
        '<style>a > b { content: "&" }</style>' +
        '<script src="/a.js"></script>' +
        '<script>if (a && b < c) d("e")</script>',
    )
  })

  it('only renders attributes that HTML knows', () => {
    expect(
      withoutHashes(
        renderTags([
          {
            tag: 'link',
            attrs: {
              rel: 'preload',
              nonce: undefined,
              title: null,
              disabled: false,
              crossorigin: true,
              tabindex: 0,
              'data-empty': '',
              suppressHydrationWarning: true,
              onLoad: () => {},
              'x><script>alert(1)</script><link y': 'z',
            },
          },
          { tag: 'meta', attrs: { httpEquiv: 'refresh', content: '5' } },
        ]),
      ),
    ).toBe(
      '<link rel="preload" crossorigin="" tabindex="0" data-empty="">' +
        '<meta http-equiv="refresh" content="5">',
    )
  })

  it('writes booleans as text where HTML has no boolean attributes', () => {
    expect(
      withoutHashes(
        renderTags([
          {
            tag: 'link',
            attrs: { 'data-a': true, 'data-b': false, 'aria-hidden': false },
          },
        ]),
      ),
    ).toBe('<link data-a="true" data-b="false" aria-hidden="false">')
  })

  it('gives every tag that a page can change in the browser a hash', () => {
    const [title, otherTitle, data, script, style] = parse(
      renderTags([
        { tag: 'title', children: 'a' },
        { tag: 'title', children: 'b' },
        { tag: 'script', attrs: { type: 'application/json' }, children: '1' },
        { tag: 'script', children: 'void 0' },
        { tag: 'style', children: 'a{}', inlineCss: true },
      ]),
    ).map((element) => element.getAttribute('data-tsr-tag'))
    expect(new Set([title, otherTitle, data]).size).toBe(3)
    for (const hash of [title, otherTitle, data]) {
      expect(hash).toMatch(/^-?\d+$/)
    }
    expect([script, style]).toEqual([null, null])
  })

  it('separates the scripts that run from all other tags', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'script', attrs: { type: 'application/json' }, children: '1' },
      { tag: 'script', children: 'void 0' },
      { tag: 'meta', attrs: { name: 'a' } },
    ]
    expect(renderTags(tags, true)).toBe('<script>void 0</script>')
    expect(withoutHashes(renderTags(tags, false))).toBe(
      '<script type="application/json">1</script><meta name="a">',
    )
  })

  it('renders a number as title', () => {
    expect(
      withoutHashes(renderTags([{ tag: 'title', children: 404 as any }])),
    ).toBe('<title>404</title>')
  })
})

describe('createTagUpdater', () => {
  const page: Array<RouterManagedTag> = [
    { tag: 'title', children: 'a <b> & "c"\r\nd' },
    { tag: 'meta', attrs: { charSet: 'utf-8' } },
    { tag: 'meta', attrs: { name: 'description', content: '"&"\r\n<>' } },
    { tag: 'meta', attrs: { httpEquiv: 'refresh', content: '5' } },
    {
      tag: 'link',
      attrs: {
        rel: 'preload',
        as: 'font',
        crossOrigin: true,
        title: null,
        'data-x': false,
      },
    },
    { tag: 'style', attrs: { nonce: 'n' }, children: 'a > b {}\r\nc {}' },
    {
      tag: 'script',
      attrs: { type: 'application/ld+json', nonce: 'n' },
      children: '{"a":"\\u003c"}',
    },
  ]

  it.each(['n', ''])(
    'takes over what the server has rendered (nonce in the document: "%s")',
    (nonce) => {
      // A document with a CSP header does not show its nonces.
      const rendered = parse(renderTags(page).replaceAll('"n"', `"${nonce}"`))
      const update = createTagUpdater(false, true)
      update(page)
      expect(head()).toEqual(rendered)
      head().forEach((element, i) => expect(element).toBe(rendered[i]))

      const next: Array<RouterManagedTag> = [
        { tag: 'title', children: 'next' },
        ...page.slice(1, 2),
      ]
      update(next)
      expect(headHtml()).toBe('<title>next</title><meta charset="utf-8">')
      expect(head()[1]).toBe(rendered[1])
    },
  )

  it('keeps what a script has changed in an element of the server', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'meta', attrs: { name: 'theme-color', content: 'light' } },
      { tag: 'link', attrs: { rel: 'preload', as: 'style', href: '/a.css' } },
    ]
    const [color, styles] = parse(renderTags(tags))
    // The visitor prefers the dark theme.
    color!.setAttribute('content', 'dark')
    // The usual way to load styles late.
    styles!.setAttribute('rel', 'stylesheet')
    const update = createTagUpdater(false, true, true)
    update(tags)
    expect(headHtml()).toBe(
      '<meta name="theme-color" content="dark">' +
        '<link rel="stylesheet" as="style" href="/a.css">',
    )
    expect(head()).toEqual([color, styles])
    update([])
    expect(head()).toEqual([])
  })

  it('replaces what the browser renders differently', () => {
    const tagsOf = (theme: string): Array<RouterManagedTag> => [
      { tag: 'title', children: theme },
      { tag: 'meta', attrs: { name: 'theme-color', content: theme } },
      { tag: 'meta', attrs: { name: 'robots', content: 'all' } },
      { tag: 'script', attrs: { type: 'application/json' }, children: theme },
      { tag: 'script', children: 'void 0' },
      { tag: 'style', children: 'a{}', inlineCss: true },
    ]
    const [icon, , , robots, , script, style] = parse(
      '<link rel="icon" href="/icon">' + renderTags(tagsOf('light')),
    )
    const update = createTagUpdater(false, true, true)
    update(tagsOf('dark').filter(({ inlineCss }: any) => !inlineCss))
    expect(headHtml()).toBe(
      '<title>dark</title>' +
        '<link rel="icon" href="/icon">' +
        '<meta name="robots" content="all">' +
        '<script>void 0</script>' +
        '<style>a{}</style>' +
        '<meta name="theme-color" content="dark">' +
        '<script type="application/json">dark</script>',
    )
    expect(head()).toEqual(
      expect.arrayContaining([icon, robots, script, style]),
    )
    expect(robots!.isConnected).toBe(true)
  })

  it('only replaces tags of the server as the head, and only once', () => {
    const [first] = parse(
      renderTags([{ tag: 'meta', attrs: { name: 'other' } }]),
    )
    // For example the tag of a component that appears before the head.
    const component = createTagUpdater(false, true)
    component([{ tag: 'meta', attrs: { name: 'component' } }])
    expect(head()).toHaveLength(2)
    const update = createTagUpdater(false, true, true)
    update([])
    expect(headHtml()).toBe('<meta name="component">')
    document.head.append(first!)
    update([{ tag: 'title', children: 'next' }])
    expect(first!.isConnected).toBe(true)
  })

  it('leaves the stylesheets of the server to the next head', () => {
    const styles: RouterManagedTag = {
      tag: 'link',
      attrs: { rel: 'stylesheet', href: '/app.css' },
    }
    const pageStyles: RouterManagedTag = { tag: 'style', children: 'a{}' }
    const preload: RouterManagedTag = {
      tag: 'link',
      attrs: { rel: 'modulepreload', href: '/app.js' },
    }
    const rendered = parse(renderTags([styles, pageStyles, preload]))
    const update = createTagUpdater(false, true, true)
    update([
      styles,
      pageStyles,
      preload,
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/browser.css' } },
    ])
    // An error view replaces the whole document.
    update()
    expect(head()).toEqual(rendered.slice(0, 2))
    const next = createTagUpdater(false, true, true)
    next([styles])
    expect(head()).toEqual(rendered.slice(0, 1))
    next([])
    expect(head()).toEqual([])
  })

  it('removes the stylesheet of a component together with it', () => {
    const tags: Array<RouterManagedTag> = [{ tag: 'style', children: 'a{}' }]
    parse(renderTags(tags))
    const update = createTagUpdater(false, true)
    update(tags)
    update()
    expect(head()).toEqual([])
  })

  it('does not take over a static tag that equals one of the page', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/app.css' } },
    ]
    const html = '<link rel="stylesheet" href="/app.css">'
    const [fixed] = parse(html + renderTags(tags))
    const update = createTagUpdater(false, true, true)
    update(tags)
    expect(head()).toHaveLength(2)
    update([])
    expect(head()).toEqual([fixed])
    expect(fixed!.isConnected).toBe(true)
  })

  it('leaves what a server has rendered for another router', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'title', children: 'page' },
      { tag: 'meta', attrs: { name: 'description', content: 'page' } },
    ]
    const rendered = parse(renderTags(tags))
    const update = createTagUpdater(false, false, true)
    update(tags)
    expect(head()).toHaveLength(4)
    update()
    expect(head()).toEqual(rendered)
    expect(rendered[0]!.isConnected).toBe(true)
  })

  it('does not take over static tags without a server', () => {
    const [title, meta] = parse(
      '<title>static</title><meta name="description" content="static">',
    )
    const update = createTagUpdater(false, false)
    update([
      { tag: 'title', children: 'page' },
      { tag: 'meta', attrs: { name: 'description', content: 'static' } },
    ])
    expect(document.title).toBe('page')
    expect(head()).toHaveLength(4)
    update([])
    expect(head()).toEqual([title, meta])
    expect(document.title).toBe('static')
  })

  it('shares the tags of another updater', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'title', children: 'page' },
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/a.css' } },
    ]
    const first = createTagUpdater(false, false)
    first(tags)
    const elements = head()
    // An error view replaces the document: its tags come before the others go.
    const second = createTagUpdater(false, false)
    second([...tags, { tag: 'meta', attrs: { name: 'robots' } }])
    first([])
    expect(head().slice(0, 2)).toEqual(elements)
    head()
      .slice(0, 2)
      .forEach((element, i) => expect(element).toBe(elements[i]))
    second([])
    expect(head()).toEqual([])
  })

  it('gives every tag its own element', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'link', attrs: { href: '/a' } },
      { tag: 'link', attrs: { href: '/a', title: null } },
    ]
    const rendered = parse(renderTags(tags))
    const update = createTagUpdater(false, true)
    update(tags)
    expect(head()).toEqual(rendered)
    update([])
    expect(head()).toEqual([])
  })

  it('shows the title of the page before a static one', () => {
    const tags: Array<RouterManagedTag> = [{ tag: 'title', children: 'page' }]
    parse('<title>static</title>' + renderTags(tags))
    createTagUpdater(false, true)(tags)
    expect(document.title).toBe('page')
    expect(head()).toHaveLength(2)
  })

  it('keeps elements while their tags stay and adds equal tags once', () => {
    const update = createTagUpdater(false, false)
    const a: RouterManagedTag = { tag: 'link', attrs: { href: '/a' } }
    const b: RouterManagedTag = { tag: 'link', attrs: { href: '/b' } }
    const c: RouterManagedTag = { tag: 'link', attrs: { href: '/c' } }
    update([a, b, { ...b }])
    const [, elementB] = head()
    expect(head()).toHaveLength(2)
    update([c, b])
    expect(head()).toHaveLength(2)
    expect(head()[0]).toBe(elementB)
    expect(head()[1]!.getAttribute('href')).toBe('/c')
  })

  it('leaves the styles of a page that the server has rendered', () => {
    const styles: RouterManagedTag = {
      tag: 'link',
      attrs: { rel: 'stylesheet', href: '/page.css' },
      permanent: true,
    }
    const [rendered] = parse(renderTags([styles]))
    const update = createTagUpdater(false, true)
    update([styles])
    update([])
    expect(head()).toEqual([rendered])
    update([styles])
    expect(head()).toEqual([rendered])

    // Nothing else would remove what the browser has added.
    const other: RouterManagedTag = { ...styles, attrs: { href: '/b.css' } }
    update([other])
    expect(head()).toHaveLength(2)
    update([])
    expect(head()).toEqual([rendered])
  })

  it('ignores the placeholder of inline styles for all pages', () => {
    const [rendered] = parse('<style>a{}</style>')
    const update = createTagUpdater(false, true)
    update([{ tag: 'style', inlineCss: true }])
    expect(head()).toEqual([rendered])
    update([])
    expect(head()).toEqual([rendered])
  })

  it.each(['server', 'browser'])(
    'listens to the events of an element from the %s',
    (source) => {
      const onLoad = vi.fn()
      const onError = vi.fn()
      const tags: Array<RouterManagedTag> = [
        { tag: 'link', attrs: { href: '/a', onLoad, 'on:error': onError } },
        { tag: 'script', attrs: { src: '/a.js', onLoad, onError } },
      ]
      if (source === 'server') {
        parse(renderTags(tags))
      }
      createTagUpdater(false, source === 'server')(tags)
      createTagUpdater(true, source === 'server')(tags)
      expect(headHtml()).toBe('<link href="/a"><script src="/a.js"></script>')
      const [link, script] = head()
      link!.dispatchEvent(new Event('load'))
      expect(onLoad).toHaveBeenCalledTimes(1)
      expect(onError).not.toHaveBeenCalled()
      script!.dispatchEvent(new Event('load'))
      link!.dispatchEvent(new Event('error'))
      expect(onLoad).toHaveBeenCalledTimes(2)
      expect(onError).toHaveBeenCalledTimes(1)
    },
  )

  it('separates the scripts that run from all other tags', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'script', attrs: { src: '/a.js' } },
      { tag: 'script', attrs: { type: 'module', src: '/b.js' } },
      { tag: 'script', attrs: { type: 'application/json' }, children: '1' },
      { tag: 'link', attrs: { href: '/c' } },
    ]
    createTagUpdater(false, false)(tags)
    expect(document.head.innerHTML).toBe(
      '<script type="application/json">1</script><link href="/c">',
    )
    document.head.innerHTML = ''
    createTagUpdater(true, false)(tags)
    expect(document.head.innerHTML).toBe(
      '<script src="/a.js"></script><script type="module" src="/b.js"></script>',
    )
  })

  it('knows a script by its resolved URL', () => {
    const [rendered] = parse(
      `<script src="${new URL('/a.js', document.baseURI)}"></script>`,
    )
    const update = createTagUpdater(true, false)
    update([{ tag: 'script', attrs: { src: '/a.js' } }])
    // It belongs to the document and not to the page.
    update([])
    expect(head()).toEqual([rendered])
  })

  it.each<RouterManagedTag>([
    { tag: 'script', attrs: { src: '/tracking.js', async: true } },
    { tag: 'script', children: 'document.body.append("tracking")' },
  ])('does not run a script that waits for consent: %j', (tag) => {
    const [blocked] = parse(renderTags([tag]))
    // A tool has changed the type before the page hydrates.
    blocked!.setAttribute('type', 'text/plain')
    createTagUpdater(true, true)([tag])
    expect(head()).toEqual([blocked])
    expect(document.body.textContent).toBe('')
  })

  it('knows a script of the document whatever its line breaks are', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'script', children: 'void 0\r\nvoid 1' },
    ]
    const rendered = parse(renderTags(tags))
    createTagUpdater(true, true)(tags)
    expect(head()).toEqual(rendered)
  })

  it('runs a script again for a page that gives it other attributes', () => {
    const update = createTagUpdater(true, false)
    update([
      { tag: 'script', attrs: { src: '/comments.js', 'data-term': 'a' } },
    ])
    const [first] = head()
    update([
      { tag: 'script', attrs: { src: '/comments.js', 'data-term': 'b' } },
    ])
    expect(first!.isConnected).toBe(false)
    expect(document.head.innerHTML).toBe(
      '<script src="/comments.js" data-term="b"></script>',
    )
  })

  it('takes over scripts of the server when the page enforces Trusted Types', () => {
    const tags: Array<RouterManagedTag> = [
      { tag: 'script', attrs: { src: '/a.js' } },
      { tag: 'script', children: 'void 0' },
      { tag: 'script', attrs: { type: 'application/json' }, children: '1' },
      { tag: 'script', attrs: { type: 'text/partytown', src: '/b.js' } },
    ]
    const rendered = parse(renderTags(tags))
    enforceTrustedTypes()
    createTagUpdater(false, true)(tags)
    createTagUpdater(true, true)(tags)
    expect(head()).toEqual(rendered)
  })

  it('runs a script on every visit of its page, but not when it takes over the document', () => {
    const scriptOf = (page: string): Array<RouterManagedTag> => [
      {
        tag: 'script',
        attrs: { nonce: 'n' },
        children: `document.body.append("${page}")`,
      },
    ]
    const [rendered] = parse(renderTags(scriptOf('server')))
    rendered!.setAttribute('nonce', '')
    const update = createTagUpdater(true, true)
    update(scriptOf('server'))
    expect(document.body.textContent).toBe('')
    expect(head()).toEqual([rendered])
    update(scriptOf('a'))
    update(scriptOf('a'))
    update(scriptOf('b'))
    update(scriptOf('a'))
    update(scriptOf('server'))
    expect(document.body.textContent).toBe('abaserver')
    update([])
    expect(head()).toEqual([])
  })
})
