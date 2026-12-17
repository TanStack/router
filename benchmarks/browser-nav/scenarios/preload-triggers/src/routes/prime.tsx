import { createFileRoute } from '@tanstack/react-router'
import { MountedRoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/prime')({
  component: () => <MountedRoutePage id="prime" />,
})
