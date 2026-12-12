import { createServerFn } from '@tanstack/react-start'
import {
  deleteCookie,
  getCookie,
  setCookie,
} from '@tanstack/react-start/server'

const COOKIE = 'view-cache-e2e-user'

export const getUserFn = createServerFn({ method: 'GET' }).handler(
  () => getCookie(COOKIE) ?? null,
)

export const loginFn = createServerFn({ method: 'POST' })
  .validator((user: string) => user)
  .handler(({ data }) => {
    setCookie(COOKIE, data, { path: '/', sameSite: 'lax', httpOnly: true })
  })

export const logoutFn = createServerFn({ method: 'POST' }).handler(() => {
  deleteCookie(COOKIE, { path: '/' })
})

export const getSecretFn = createServerFn({ method: 'GET' }).handler(() => {
  const user = getCookie(COOKIE)
  if (!user) {
    throw new Error('Unauthorized')
  }
  return `secret of ${user}`
})
