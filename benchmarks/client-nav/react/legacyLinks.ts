// The control also builds against revisions predating the private Link helpers.
export { Link } from '@tanstack/react-router'
export const future = false
export const track = false
export const linkProps = {}
export const defaultPreload = undefined
export function selectLinks() {
  return { future: false, active: true, intent: false }
}
