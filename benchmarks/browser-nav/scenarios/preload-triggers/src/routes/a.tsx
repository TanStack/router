import { createFileRoute } from '@tanstack/react-router'
import { MountedRoutePage } from '../../../shared/Marker.tsx'
import { load } from '../visits.ts'

export const Route = createFileRoute('/a')({
  loader: (context) => load(context, import.meta.url),
  component: () => <MountedRoutePage id="a" />,
})
