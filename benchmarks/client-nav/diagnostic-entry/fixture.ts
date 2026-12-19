import * as React from 'react'
import * as api from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import { fixture } from './routes'

export const startInstance = undefined
export const hasPluginAdapters = false
export const pluginSerializationAdapters = []
export function getRouter() {
  if (
    isServer ||
    React.version !== '19.3.1' ||
    typeof React.use !== 'function'
  ) {
    throw Error('Expected production React 19.3.1 client')
  }
  const state = window.state
  state.factory++
  state.router = fixture(React, api, state)
  return state.router
}
