import { useRef } from 'react'
import { useLocation } from '@tanstack/react-router'

/**
 * The location hash while `pathname` is current. The location changes as
 * soon as a navigation away starts, before this route unmounts; keeping the
 * last hash then stops the page from re-keying its Marker on the way out.
 */
export function useRouteHash(pathname: string) {
  const hash = useLocation({
    select: (location) =>
      location.pathname === pathname ? location.hash : null,
  })
  const last = useRef(hash ?? '')
  if (hash !== null) {
    last.current = hash
  }
  return last.current
}
