import { createFileRoute } from '@tanstack/react-router'
import { Counter } from '../components'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/checkout')({
  // Payment forms must always start fresh.
  viewCache: false,
  component: Checkout,
})

function Checkout() {
  const mountNo = useTrack('checkout')
  return (
    <section data-testid="checkout">
      <h1>Checkout (mount #{mountNo})</h1>
      <input aria-label="Card number" />
      <Counter testId="checkout-counter" />
    </section>
  )
}
