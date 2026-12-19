import { hydrateRoot as hydrate } from 'react-dom/client'

export function hydrateRoot(container, tree) {
  const state = window.state
  state.root = hydrate(container, tree, {
    onRecoverableError: state.fail,
    onUncaughtError: state.fail,
  })
  return state.root
}
