import { Navigate, createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/redirect')({
  component: Redirect,
})

function Redirect() {
  useTrack('redirect')
  return <Navigate to="/xyz" />
}
