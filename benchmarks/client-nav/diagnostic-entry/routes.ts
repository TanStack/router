export function fixture(React, api, state) {
  const el = React.createElement
  const { createRootRoute, createRoute, createRouter, HeadContent, Scripts } =
    api
  const root = createRootRoute({
    shellComponent: Shell,
    beforeLoad() {
      if (state) {
        throw Error('client beforeLoad')
      }
      return { id: 4 }
    },
  })
  const leaf = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader({ context }) {
      if (state) {
        throw Error('client loader')
      }
      return `Restored ${context.id}`
    },
    component: Leaf,
  })
  function control(id, text) {
    const generated = React.useId()
    if (state) {
      state.render[id]++
      state.id[id] = generated
    }
    const useLayout = state ? React.useLayoutEffect : React.useEffect
    useLayout(() => {
      state.step(`${id}:layout`)
      queueMicrotask(() => state.check(id))
    }, [])
    React.useEffect(() => {
      state.effect[id]++
      state.step(`${id}:effect`)
      if (state.effect.shell && state.effect.leaf) {
        state.ready()
      }
    }, [])
    return el(
      'button',
      { id, 'data-id': generated, onClick: () => state.click[id]++ },
      text,
    )
  }
  function Shell({ children }) {
    return el(
      'html',
      { lang: 'en' },
      el('head', null, el(HeadContent)),
      el('body', null, control('shell', 'App'), children, el(Scripts)),
    )
  }
  function Leaf() {
    return control('leaf', leaf.useLoaderData())
  }
  return createRouter({
    routeTree: root.addChildren([leaf]),
    isServer: !state,
    hydrate: state && state.standalone ? () => undefined : undefined,
  })
}
