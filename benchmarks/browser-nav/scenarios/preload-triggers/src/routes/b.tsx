import { createFileRoute } from '@tanstack/react-router'
import { MountedRoutePage } from '../../../shared/Marker.tsx'
import { load } from '../visits.ts'

export const Route = createFileRoute('/b')({
  loader: (context) => load(context, import.meta.url),
  component: () => <MountedRoutePage id="b" />,
})
